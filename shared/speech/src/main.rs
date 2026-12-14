//! Voice typing for the IDE hosts: records the default microphone and transcribes it offline with
//! Whisper. `speech-to-text --model-dir <folder>`; JSON commands on stdin, one per line
//! (`start`, `stop`, `cancel`), JSON events on stdout (see `protocol`). The model is downloaded
//! into the folder on first use; nothing else touches the network. The process lives as long as
//! its stdin.

mod audio;
mod capture;
mod engine;
mod model;
mod protocol;
mod whisper;

use std::io::{self, BufRead};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::mpsc::{self, Sender};
use std::thread;

use engine::Message;
use protocol::{emit, parse_command, ErrorKind, Event};

const MODEL_DIR_FLAG: &str = "--model-dir";

/// The folder after `--model-dir`, if the arguments name one.
fn model_dir(mut arguments: impl Iterator<Item = String>) -> Option<PathBuf> {
    arguments
        .find(|argument| argument == MODEL_DIR_FLAG)
        .and_then(|_| arguments.next())
        .map(PathBuf::from)
}

fn read_commands(sender: &Sender<Message>) {
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else {
            break;
        };
        if line.trim().is_empty() {
            continue;
        }
        let message = match parse_command(&line) {
            Ok(command) => Message::Command(command),
            Err(message) => {
                emit(&Event::Error {
                    kind: ErrorKind::BadCommand,
                    message,
                });
                continue;
            }
        };
        if sender.send(message).is_err() {
            return;
        }
    }
    let _sent = sender.send(Message::Closed);
}

fn main() -> ExitCode {
    let Some(model_root) = model_dir(std::env::args().skip(1)) else {
        eprintln!("usage: speech-to-text {MODEL_DIR_FLAG} <folder for the speech model>");
        return ExitCode::FAILURE;
    };
    let (sender, messages) = mpsc::channel();
    let reader = sender.clone();
    thread::spawn(move || read_commands(&reader));
    engine::run(&model_root, sender, &messages);
    ExitCode::SUCCESS
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arguments(list: &[&str]) -> impl Iterator<Item = String> {
        list.iter()
            .map(|argument| (*argument).to_owned())
            .collect::<Vec<_>>()
            .into_iter()
    }

    #[test]
    fn the_model_folder_comes_from_its_flag() {
        assert_eq!(
            model_dir(arguments(&["--model-dir", "/data/speech"])),
            Some(PathBuf::from("/data/speech"))
        );
        assert_eq!(model_dir(arguments(&["--model-dir"])), None);
        assert_eq!(model_dir(arguments(&[])), None);
    }
}
