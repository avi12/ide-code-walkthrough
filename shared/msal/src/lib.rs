//! Silent sign-in through Microsoft's `msalruntime.dll`, off Node's thread.

use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Error, Result, Task};
use napi_derive::napi;

mod runtime;

/// What one sign-in asks for.
#[napi(object)]
#[derive(Clone)]
pub struct TokenRequest {
    /// Where `msalruntime.dll` is.
    pub runtime_path: String,
    /// The application asking.
    pub client_id: String,
    /// The sign-in service.
    pub authority: String,
    /// What the token is for.
    pub scope: String,
}

/// The sign-in as work for Node's thread pool.
pub struct AcquireToken(TokenRequest);

impl Task for AcquireToken {
    type Output = String;
    type JsValue = String;

    fn compute(&mut self) -> Result<String> {
        runtime::acquire(&self.0).map_err(Error::from_reason)
    }

    fn resolve(&mut self, _env: Env, token: String) -> Result<String> {
        Ok(token)
    }
}

/// Resolves to an access token for the account Windows is signed in to.
#[napi]
pub fn acquire_token(request: TokenRequest) -> AsyncTask<AcquireToken> {
    AsyncTask::new(AcquireToken(request))
}
