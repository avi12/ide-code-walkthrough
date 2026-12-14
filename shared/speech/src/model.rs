//! The speech model's files: fetched on first use into the folder the host names, each checked
//! against its pinned size and SHA-256. Nothing else in the crate touches the network.

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use sha2::{Digest, Sha256};

use crate::protocol::ErrorKind;

/// One file the model needs, at a pinned revision.
pub(crate) struct ModelFile {
    pub(crate) name: &'static str,
    url: &'static str,
    size: u64,
    sha256: &'static str,
}

/// The folder, under the host's, that holds this model; a new model gets a new folder.
const MODEL_FOLDER: &str = "whisper-small-q8_0";

/// The quantized weights: Whisper small (multilingual), 8-bit, in candle's GGUF naming.
pub(crate) const WEIGHTS: ModelFile = ModelFile {
    name: "whisper-small-q8_0.gguf",
    url: "https://huggingface.co/oxide-lab/whisper-small-GGUF/resolve/67b1bf8be07d7a0b836fbf1ecd354b19383ac288/whisper-small-q8_0.gguf",
    size: 258_781_600,
    sha256: "26d317490c2eb1b06ab36c28a13a0cf6fedb04e019d43fbe80bdec37b71cebf4",
};

/// The architecture, from `OpenAI`'s own repository.
pub(crate) const CONFIG: ModelFile = ModelFile {
    name: "config.json",
    url: "https://huggingface.co/openai/whisper-small/resolve/973afd24965f72e36ca33b3055d56a652f456b4d/config.json",
    size: 1_967,
    sha256: "e6a2b489da1b5aed65a8eb8d1e7466fa867ad5643a8bc138ba708bd56b2875c4",
};

/// The vocabulary, from `OpenAI`'s own repository.
pub(crate) const TOKENIZER: ModelFile = ModelFile {
    name: "tokenizer.json",
    url: "https://huggingface.co/openai/whisper-small/resolve/973afd24965f72e36ca33b3055d56a652f456b4d/tokenizer.json",
    size: 2_480_466,
    sha256: "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566",
};

const FILES: [&ModelFile; 3] = [&CONFIG, &TOKENIZER, &WEIGHTS];

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const CHUNK_BYTES: usize = 64 * 1024;
/// Progress is told at most once per this many bytes, and once at the end.
const PROGRESS_STEP: u64 = 2 * 1024 * 1024;

/// Why the model is not on disk.
#[derive(Debug)]
pub(crate) struct ModelError {
    pub(crate) kind: ErrorKind,
    pub(crate) message: String,
}

impl ModelError {
    fn download(file: &ModelFile, error: impl std::fmt::Display) -> Self {
        Self {
            kind: ErrorKind::DownloadFailed,
            message: format!("{}: {error}", file.name),
        }
    }
}

/// The model's folder under `root`.
pub(crate) fn model_folder(root: &Path) -> PathBuf {
    root.join(MODEL_FOLDER)
}

/// A file counts as there once its size matches: its checksum was checked when it was written.
fn is_present(folder: &Path, file: &ModelFile) -> bool {
    fs::metadata(folder.join(file.name)).is_ok_and(|meta| meta.len() == file.size)
}

/// Whether every file is there, so `ensure` would not touch the network.
pub(crate) fn is_ready(folder: &Path) -> bool {
    FILES.iter().all(|file| is_present(folder, file))
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut text, byte| {
            let _written = write!(text, "{byte:02x}");
            text
        })
}

/// Copies `source` into `target`, hashing as it goes; `on_bytes` hears each chunk's size.
fn copy_hashing(
    source: &mut impl Read,
    target: &mut impl Write,
    on_bytes: &mut impl FnMut(u64),
) -> io::Result<(u64, String)> {
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; CHUNK_BYTES];
    let mut total = 0_u64;
    loop {
        let read = source.read(&mut buffer)?;
        let Some(chunk) = buffer.get(..read) else {
            break;
        };
        if chunk.is_empty() {
            break;
        }
        hasher.update(chunk);
        target.write_all(chunk)?;
        let length = u64::try_from(read).unwrap_or(0);
        total += length;
        on_bytes(length);
    }
    target.flush()?;
    Ok((total, hex(&hasher.finalize())))
}

#[expect(
    deprecated,
    reason = "ring lacks post-quantum key exchange; aws-lc-rs has it but needs CMake to build, and the files are public and checked by SHA-256"
)]
fn agent() -> ureq::Agent {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let tls = ureq::tls::TlsConfig::builder()
        .unversioned_rustls_crypto_provider(provider)
        .build();
    ureq::Agent::config_builder()
        .timeout_connect(Some(CONNECT_TIMEOUT))
        .tls_config(tls)
        .build()
        .new_agent()
}

fn download(
    agent: &ureq::Agent,
    folder: &Path,
    file: &ModelFile,
    on_bytes: &mut impl FnMut(u64),
) -> Result<(), ModelError> {
    let partial = folder.join(format!("{}.part", file.name));
    let response = agent
        .get(file.url)
        .call()
        .map_err(|error| ModelError::download(file, error))?;
    let mut body = response.into_body().into_reader();
    let mut target = File::create(&partial).map_err(|error| ModelError::download(file, error))?;
    let copied = copy_hashing(&mut body, &mut target, on_bytes);
    drop(target);
    let (size, sha256) = match copied {
        Ok(result) => result,
        Err(error) => {
            let _removed = fs::remove_file(&partial);
            return Err(ModelError::download(file, error));
        }
    };
    if size != file.size || sha256 != file.sha256 {
        let _removed = fs::remove_file(&partial);
        return Err(ModelError {
            kind: ErrorKind::ModelCorrupt,
            message: format!("{}: got {size} bytes with SHA-256 {sha256}", file.name),
        });
    }
    fs::rename(&partial, folder.join(file.name)).map_err(|error| ModelError::download(file, error))
}

/// Makes sure every file is in `folder`, downloading the missing ones; `progress(received, total)`
/// hears the bytes across all files, the ones already there counted as received.
pub(crate) fn ensure(folder: &Path, mut progress: impl FnMut(u64, u64)) -> Result<(), ModelError> {
    if is_ready(folder) {
        return Ok(());
    }
    fs::create_dir_all(folder).map_err(|error| ModelError {
        kind: ErrorKind::DownloadFailed,
        message: format!("{}: {error}", folder.display()),
    })?;
    let total: u64 = FILES.iter().map(|file| file.size).sum();
    let mut received: u64 = FILES
        .iter()
        .filter(|file| is_present(folder, file))
        .map(|file| file.size)
        .sum();
    let mut told = received;
    progress(received, total);
    let agent = agent();
    for file in FILES.into_iter().filter(|file| !is_present(folder, file)) {
        download(&agent, folder, file, &mut |bytes| {
            received += bytes;
            if received - told >= PROGRESS_STEP {
                told = received;
                progress(received, total);
            }
        })?;
    }
    progress(total, total);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copying_hashes_and_counts_every_byte() {
        let source = vec![7_u8; CHUNK_BYTES * 2 + 5];
        let mut target = Vec::new();
        let mut heard = 0;
        let (size, sha256) = copy_hashing(&mut source.as_slice(), &mut target, &mut |bytes| {
            heard += bytes;
        })
        .unwrap();
        assert_eq!(size, u64::try_from(source.len()).unwrap());
        assert_eq!(heard, size);
        assert_eq!(target, source);
        assert_eq!(sha256, hex(&Sha256::digest(&source)));
    }

    #[test]
    fn the_empty_input_has_the_known_digest() {
        let (size, sha256) =
            copy_hashing(&mut [].as_slice(), &mut Vec::new(), &mut |_| {}).unwrap();
        assert_eq!(size, 0);
        assert_eq!(
            sha256,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn a_folder_without_the_files_is_not_ready() {
        let folder = std::env::temp_dir().join("speech-to-text-test-missing");
        assert!(!is_ready(&folder));
    }

    #[test]
    fn pinned_urls_name_their_files() {
        for file in FILES {
            assert!(file.url.ends_with(file.name), "{}", file.url);
            assert_eq!(file.sha256.len(), 64);
        }
    }
}
