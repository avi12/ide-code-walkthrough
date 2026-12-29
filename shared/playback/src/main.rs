//! Plays a clip for the IDE hosts. `clip-player [--device <name>] <file.wav>` plays it to its end
//! on the speakers of that name, or on the system's default ones when none are named or they are
//! not connected; stopping the process stops the sound. `clip-player --list` answers the names of
//! the speakers there are, as a JSON array.

mod clip;
mod playback;
mod speakers;

use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const DEVICE_FLAG: &str = "--device";
const LIST_FLAG: &str = "--list";

/// What the arguments ask for.
#[derive(Debug, PartialEq, Eq)]
enum Request {
    List,
    Play {
        device: Option<String>,
        file: PathBuf,
    },
}

fn parse(mut arguments: impl Iterator<Item = String>) -> Option<Request> {
    let first = arguments.next()?;
    if first == LIST_FLAG {
        return Some(Request::List);
    }
    if first != DEVICE_FLAG {
        return Some(Request::Play {
            device: None,
            file: first.into(),
        });
    }
    let device = arguments.next()?;
    Some(Request::Play {
        device: Some(device),
        file: arguments.next()?.into(),
    })
}

fn list() -> Result<(), Box<dyn Error>> {
    println!("{}", serde_json::to_string(&speakers::names()?)?);
    Ok(())
}

fn play(file: &Path, device: Option<&str>) -> Result<(), Box<dyn Error>> {
    let clip = clip::read(file)?;
    playback::play(&speakers::find(device)?, &clip)?;
    Ok(())
}

fn main() -> ExitCode {
    let done = match parse(std::env::args().skip(1)) {
        None => {
            eprintln!("usage: clip-player [{DEVICE_FLAG} <name>] <file.wav> | {LIST_FLAG}");
            return ExitCode::FAILURE;
        }
        Some(Request::List) => list(),
        Some(Request::Play { device, file }) => play(&file, device.as_deref()),
    };
    if let Err(error) = done {
        eprintln!("{error}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parsed(list: &[&str]) -> Option<Request> {
        parse(list.iter().map(|argument| (*argument).to_owned()))
    }

    #[test]
    fn a_file_plays_on_the_default_speakers_unless_others_are_named() {
        assert_eq!(
            parsed(&["a.wav"]),
            Some(Request::Play {
                device: None,
                file: "a.wav".into()
            })
        );
        assert_eq!(
            parsed(&["--device", "Headphones (USB)", "a.wav"]),
            Some(Request::Play {
                device: Some("Headphones (USB)".to_owned()),
                file: "a.wav".into()
            })
        );
    }

    #[test]
    fn an_unfinished_request_is_none() {
        assert_eq!(parsed(&["--list"]), Some(Request::List));
        assert_eq!(parsed(&[]), None);
        assert_eq!(parsed(&["--device"]), None);
        assert_eq!(parsed(&["--device", "Headphones (USB)"]), None);
    }
}
