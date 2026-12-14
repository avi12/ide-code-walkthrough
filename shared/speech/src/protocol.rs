//! The wire: one JSON command per stdin line, one JSON event per stdout line. The TypeScript twin of
//! these shapes is `shared/src/node/speech/protocol.ts`; change both together.

use std::io::{self, Write};

use serde::{Deserialize, Serialize};

/// What the host asks for.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub(crate) enum Command {
    /// Opens the default microphone and records until `stop`, `cancel` or a long silence.
    Start {
        /// Whisper language codes the speech may be in: one forces it, several narrow the
        /// detection to them, none lets Whisper pick among all it knows.
        #[serde(default)]
        languages: Vec<String>,
    },
    /// Ends the recording and transcribes it.
    Stop,
    /// Ends the recording, or drops the transcription under way, without a transcript.
    Cancel,
}

/// Why something failed, from a closed set the host translates into words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum ErrorKind {
    /// The system has no input device.
    NoMicrophone,
    /// The system refused access to the microphone, or it delivers only digital silence.
    MicrophoneBlocked,
    /// The microphone failed to open or stopped while recording.
    MicrophoneFailed,
    /// The speech model could not be downloaded.
    DownloadFailed,
    /// A downloaded file did not match its size or checksum.
    ModelCorrupt,
    /// The speech model failed to load or to run.
    ModelFailed,
    /// A stdin line was not a command.
    BadCommand,
}

/// What the binary tells the host.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum Event {
    /// Bytes of the speech model downloaded so far, on its first use.
    #[serde(rename_all = "camelCase")]
    ModelProgress {
        received_bytes: u64,
        total_bytes: u64,
    },
    /// The microphone is open and recording.
    Listening,
    /// The loudness of the last moment, from 0 (silence) to 1 (full scale), for a meter.
    Level { value: f32 },
    /// The recording ended (asked for, or after a long silence) and is being transcribed.
    Transcribing,
    /// What was said; empty when nothing was.
    Transcript {
        text: String,
        language: Option<String>,
    },
    /// Something failed; the recording or transcription it belonged to is over.
    Error { kind: ErrorKind, message: String },
}

/// Reads one stdin line as a command; the error is for a log.
pub(crate) fn parse_command(line: &str) -> Result<Command, String> {
    serde_json::from_str(line.trim()).map_err(|error| error.to_string())
}

/// Writes one event as a line on stdout; any thread may call it, a line is never interleaved.
pub(crate) fn emit(event: &Event) {
    let Ok(line) = serde_json::to_string(event) else {
        return;
    };
    let mut stdout = io::stdout().lock();
    // A closed stdout means the host is gone; stdin's end then stops the process
    if writeln!(stdout, "{line}").is_ok() {
        let _flushed = stdout.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commands_parse_with_and_without_languages() {
        assert_eq!(
            parse_command(r#"{"type":"start"}"#),
            Ok(Command::Start { languages: vec![] })
        );
        assert_eq!(
            parse_command(r#"{"type":"start","languages":["en","he"]}"#),
            Ok(Command::Start {
                languages: vec!["en".to_owned(), "he".to_owned()]
            })
        );
        assert_eq!(parse_command("{\"type\":\"stop\"}\r\n"), Ok(Command::Stop));
        assert_eq!(parse_command(r#"{"type":"cancel"}"#), Ok(Command::Cancel));
    }

    #[test]
    fn unknown_commands_and_fields_are_refused() {
        assert!(parse_command(r#"{"type":"record"}"#).is_err());
        assert!(parse_command(r#"{"type":"start","now":true}"#).is_err());
        assert!(parse_command("start").is_err());
    }

    #[test]
    fn events_are_camel_case_lines() {
        let progress = Event::ModelProgress {
            received_bytes: 5,
            total_bytes: 10,
        };
        assert_eq!(
            serde_json::to_string(&progress).unwrap(),
            r#"{"type":"modelProgress","receivedBytes":5,"totalBytes":10}"#
        );
        let error = Event::Error {
            kind: ErrorKind::MicrophoneBlocked,
            message: "no".to_owned(),
        };
        assert_eq!(
            serde_json::to_string(&error).unwrap(),
            r#"{"type":"error","kind":"microphoneBlocked","message":"no"}"#
        );
        let transcript = Event::Transcript {
            text: "hi".to_owned(),
            language: Some("en".to_owned()),
        };
        assert_eq!(
            serde_json::to_string(&transcript).unwrap(),
            r#"{"type":"transcript","text":"hi","language":"en"}"#
        );
    }
}
