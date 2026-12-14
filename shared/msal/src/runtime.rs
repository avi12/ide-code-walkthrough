//! The part of `msalruntime.dll`'s C interface a silent sign-in needs.

use std::ffi::c_void;
use std::ptr::{null_mut, NonNull};
use std::sync::mpsc::{channel, Sender};
use std::sync::OnceLock;
use std::time::Duration;

use libloading::Library;

use crate::TokenRequest;

const REDIRECT_URI: &str = "https://login.microsoftonline.com/common/oauth2/nativeclient";
/// Without it the consumer sign-in broker refuses the request.
const REQUEST_TYPE: (&str, &str) = ("msal_request_type", "consumer_passthrough");
const CORRELATION_ID: &str = "6f9619ff-8b86-d011-b42d-00c04fc964ff";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(20);

/// An object the DLL owns; null when it made none.
type Handle = *mut c_void;
/// A UTF-16 string ending in zero.
type Wide = *const u16;
type Done = unsafe extern "C" fn(Handle, *mut c_void);
type Startup = unsafe extern "C" fn() -> Handle;
type Create = unsafe extern "C" fn(Wide, Wide, *mut Handle) -> Handle;
type SetValue = unsafe extern "C" fn(Handle, Wide) -> Handle;
type SetPair = unsafe extern "C" fn(Handle, Wide, Wide) -> Handle;
type SignIn = unsafe extern "C" fn(Handle, Wide, Done, *mut c_void, *mut Handle) -> Handle;
type GetError = unsafe extern "C" fn(Handle, *mut Handle) -> Handle;
type GetToken = unsafe extern "C" fn(Handle, *mut u16, *mut i32) -> Handle;
type Release = unsafe extern "C" fn(Handle) -> Handle;

/// Loaded and started once: the DLL keeps its own cache and threads, so it is never unloaded.
static LIBRARY: OnceLock<Result<Library, String>> = OnceLock::new();

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn symbol<T: Copy>(library: &Library, name: &str) -> Result<T, String> {
    // SAFETY: every `T` asked for below is the signature the DLL exports under `name`.
    let found = unsafe { library.get::<T>(name.as_bytes()) };
    found
        .map(|function| *function)
        .map_err(|error| format!("msalruntime.dll lacks {name}: {error}"))
}

fn start(path: &str) -> Result<Library, String> {
    // SAFETY: loading Microsoft's DLL runs only its own initialisation.
    let library =
        unsafe { Library::new(path) }.map_err(|error| format!("cannot load {path}: {error}"))?;
    let startup: Startup = symbol(&library, "MSALRUNTIME_Startup")?;
    // SAFETY: takes nothing and is called once, before anything else.
    let failure = unsafe { startup() };
    if !failure.is_null() {
        return Err("msalruntime.dll did not start".to_owned());
    }
    Ok(library)
}

/// Gives a DLL object back when it goes out of scope.
struct Owned {
    handle: NonNull<c_void>,
    release: Release,
}

impl Owned {
    fn new(library: &Library, handle: Handle, release: &str) -> Result<Option<Self>, String> {
        let release: Release = symbol(library, release)?;
        Ok(NonNull::new(handle).map(|handle| Self { handle, release }))
    }

    fn get(&self) -> Handle {
        self.handle.as_ptr()
    }
}

impl Drop for Owned {
    fn drop(&mut self) {
        // SAFETY: the handle is non-null, owned here alone, and paired with its release function.
        unsafe { (self.release)(self.handle.as_ptr()) };
    }
}

/// Fails when a call handed back an error object.
fn check(library: &Library, failure: Handle, what: &str) -> Result<(), String> {
    match Owned::new(library, failure, "MSALRUNTIME_ReleaseError")? {
        Some(_error) => Err(what.to_owned()),
        None => Ok(()),
    }
}

fn parameters(library: &Library, request: &TokenRequest) -> Result<Owned, String> {
    let create: Create = symbol(library, "MSALRUNTIME_CreateAuthParameters")?;
    let set_scopes: SetValue = symbol(library, "MSALRUNTIME_SetRequestedScopes")?;
    let set_redirect: SetValue = symbol(library, "MSALRUNTIME_SetRedirectUri")?;
    let set_pair: SetPair = symbol(library, "MSALRUNTIME_SetAdditionalParameter")?;
    let client_id = wide(&request.client_id);
    let authority = wide(&request.authority);
    let mut made: Handle = null_mut();
    // SAFETY: both strings outlive the call and `made` is a valid place for the new object.
    let failure = unsafe { create(client_id.as_ptr(), authority.as_ptr(), &raw mut made) };
    check(library, failure, "the sign-in could not be set up")?;
    let owned = Owned::new(library, made, "MSALRUNTIME_ReleaseAuthParameters")?
        .ok_or_else(|| "the sign-in could not be set up".to_owned())?;

    let scope = wide(&request.scope);
    let redirect = wide(REDIRECT_URI);
    let (key, value) = (wide(REQUEST_TYPE.0), wide(REQUEST_TYPE.1));
    // SAFETY: `owned` is a live parameters object and the string outlives the call.
    let failure = unsafe { set_scopes(owned.get(), scope.as_ptr()) };
    check(library, failure, "the scope was refused")?;
    // SAFETY: as above.
    let failure = unsafe { set_redirect(owned.get(), redirect.as_ptr()) };
    check(library, failure, "the redirect address was refused")?;
    // SAFETY: as above, with both strings alive.
    let failure = unsafe { set_pair(owned.get(), key.as_ptr(), value.as_ptr()) };
    check(library, failure, "the request type was refused")?;
    Ok(owned)
}

/// Called by the DLL, on a thread of its own, with the sign-in's result.
unsafe extern "C" fn done(result: Handle, data: *mut c_void) {
    // SAFETY: `data` is the boxed sender `sign_in` handed over, and the DLL calls this once.
    let sender = unsafe { Box::from_raw(data.cast::<Sender<usize>>()) };
    // Nobody listens after a timeout, and there is nothing to tell then
    let _unheard = sender.send(result.addr());
}

fn sign_in(library: &Library, parameters: &Owned) -> Result<Owned, String> {
    let begin: SignIn = symbol(library, "MSALRUNTIME_SignInSilentlyAsync")?;
    let (sender, receiver) = channel::<usize>();
    let data = Box::into_raw(Box::new(sender)).cast::<c_void>();
    let correlation = wide(CORRELATION_ID);
    let mut pending: Handle = null_mut();
    // SAFETY: the parameters are live, and `data` stays valid until `done` takes it back.
    let failure = unsafe {
        begin(
            parameters.get(),
            correlation.as_ptr(),
            done,
            data,
            &raw mut pending,
        )
    };
    if let Err(reason) = check(library, failure, "the sign-in did not start") {
        // SAFETY: a call that failed to start never calls `done`, so the box is still ours.
        drop(unsafe { Box::from_raw(data.cast::<Sender<usize>>()) });
        return Err(reason);
    }
    let _pending = Owned::new(library, pending, "MSALRUNTIME_ReleaseAsyncHandle")?;
    let address = receiver
        .recv_timeout(SIGN_IN_TIMEOUT)
        .map_err(|_| "the sign-in took more than 20 s".to_owned())?;
    let result = std::ptr::with_exposed_provenance_mut::<c_void>(address);
    Owned::new(library, result, "MSALRUNTIME_ReleaseAuthResult")?
        .ok_or_else(|| "the sign-in gave no result".to_owned())
}

fn access_token(library: &Library, result: &Owned) -> Result<String, String> {
    let get_error: GetError = symbol(library, "MSALRUNTIME_GetError")?;
    let get_token: GetToken = symbol(library, "MSALRUNTIME_GetAccessToken")?;
    let mut error: Handle = null_mut();
    // SAFETY: `result` is live and `error` is a valid place for the answer.
    let failure = unsafe { get_error(result.get(), &raw mut error) };
    check(library, failure, "the sign-in's outcome could not be read")?;
    check(library, error, "no token: Windows is not signed in to a personal Microsoft account, or the account cannot get one for this scope")?;

    let mut size = 0_i32;
    // SAFETY: a null buffer asks only for the size; the "buffer too small" error is expected.
    let too_small = unsafe { get_token(result.get(), null_mut(), &raw mut size) };
    drop(Owned::new(library, too_small, "MSALRUNTIME_ReleaseError")?);
    let length = usize::try_from(size).map_err(|_| "the token has no size".to_owned())?;
    let mut buffer = vec![0_u16; length];
    // SAFETY: `buffer` holds the `size` units the DLL asked for.
    let failure = unsafe { get_token(result.get(), buffer.as_mut_ptr(), &raw mut size) };
    check(library, failure, "the token could not be read")?;
    let end = buffer
        .iter()
        .position(|&unit| unit == 0)
        .unwrap_or(buffer.len());
    buffer.truncate(end);
    String::from_utf16(&buffer).map_err(|_| "the token is not text".to_owned())
}

/// An access token for the account Windows is signed in to. Blocks for as long as the sign-in takes.
pub(crate) fn acquire(request: &TokenRequest) -> Result<String, String> {
    let library = LIBRARY
        .get_or_init(|| start(&request.runtime_path))
        .as_ref()
        .map_err(Clone::clone)?;
    let parameters = parameters(library, request)?;
    let result = sign_in(library, &parameters)?;
    access_token(library, &result)
}
