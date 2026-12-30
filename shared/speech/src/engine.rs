//! The state machine. One thread owns the microphone and answers the host's commands; a worker
//! thread owns the model (download, load, transcription), so a long transcription never holds up
//! a `cancel` or the next `start`.

use std::path::Path;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::Duration;

use crate::capture::{self, Recording};
use crate::level::{level_of, Gate, Verdict};
use crate::model;
use crate::protocol::{emit, Command, ErrorKind, Event, Failure};
use crate::whisper::transcriber::{Transcriber, Transcript};
use pcm::resample;

/// How often a recording is drained, measured and its level told.
const TICK: Duration = Duration::from_millis(100);
/// Whisper's rate.
const MODEL_RATE: u32 = 16_000;

/// A transcription, told apart from the ones a `cancel` dropped.
type JobId = u64;

/// What reaches the engine's thread.
pub(crate) enum Message {
    /// A line from the host.
    Command(Command),
    /// The host closed stdin: time to go.
    Closed,
    /// The microphone failed while recording.
    Fault(Failure),
    /// The model is loaded, or why it is not.
    Prepared(Result<(), Failure>),
    /// A transcription finished.
    Transcribed {
        id: JobId,
        result: Result<Transcript, Failure>,
    },
}

/// Work for the model's thread.
enum Job {
    Prepare,
    Transcribe {
        id: JobId,
        samples: Vec<f32>,
        rate: u32,
        languages: Vec<String>,
    },
}

fn prepare(folder: &Path, loaded: &mut Option<Transcriber>) -> Result<(), Failure> {
    if loaded.is_some() {
        return Ok(());
    }
    model::ensure(folder, |received_bytes, total_bytes| {
        emit(&Event::ModelProgress {
            received_bytes,
            total_bytes,
        });
    })?;
    let transcriber =
        Transcriber::load(folder).map_err(|error| Failure::new(ErrorKind::ModelFailed, error))?;
    *loaded = Some(transcriber);
    Ok(())
}

fn run_worker(folder: &Path, jobs: &Receiver<Job>, replies: &Sender<Message>) {
    let mut loaded = None;
    for job in jobs {
        let reply = match job {
            Job::Prepare => Message::Prepared(prepare(folder, &mut loaded)),
            Job::Transcribe {
                id,
                samples,
                rate,
                languages,
            } => {
                let result = loaded
                    .as_mut()
                    .ok_or_else(|| "the model is not loaded".into())
                    .and_then(|transcriber| {
                        transcriber.transcribe(&resample(&samples, rate, MODEL_RATE), &languages)
                    })
                    .map_err(|error| Failure::new(ErrorKind::ModelFailed, error));
                Message::Transcribed { id, result }
            }
        };
        if replies.send(reply).is_err() {
            return;
        }
    }
}

struct Listening {
    recording: Recording,
    samples: Vec<f32>,
    fresh: Vec<f32>,
    gate: Gate,
    languages: Vec<String>,
}

/// The engine's state; `listening` and `pending` are independent, so the next recording may start
/// while the last one is still being transcribed.
struct Engine {
    jobs: Sender<Job>,
    faults: Sender<Message>,
    listening: Option<Listening>,
    pending: Option<JobId>,
    next_id: JobId,
    prepared: bool,
}

impl Engine {
    fn start(&mut self, languages: Vec<String>) {
        if self.listening.is_some() {
            return;
        }
        let faults = self.faults.clone();
        let recording = match capture::open(move |fault| {
            let _sent = faults.send(Message::Fault(fault));
        }) {
            Ok(recording) => recording,
            Err(fault) => return emit(&Event::Error(fault)),
        };
        self.listening = Some(Listening {
            gate: Gate::new(recording.rate()),
            recording,
            samples: Vec::new(),
            fresh: Vec::new(),
            languages,
        });
        emit(&Event::Listening);
        if !self.prepared {
            let _sent = self.jobs.send(Job::Prepare);
        }
    }

    /// Ends the recording; transcribes it if anything was said.
    fn stop(&mut self) {
        let Some(mut listening) = self.listening.take() else {
            return;
        };
        listening.recording.drain(&mut listening.samples);
        if !listening.gate.heard_speech() {
            return emit(&Event::Transcript {
                text: String::new(),
                language: None,
            });
        }
        let id = self.next_id;
        self.next_id += 1;
        self.pending = Some(id);
        emit(&Event::Transcribing);
        let _sent = self.jobs.send(Job::Transcribe {
            id,
            rate: listening.recording.rate(),
            samples: listening.samples,
            languages: listening.languages,
        });
    }

    fn tick(&mut self) {
        let Some(listening) = self.listening.as_mut() else {
            return;
        };
        listening.recording.drain(&mut listening.fresh);
        let level = level_of(&listening.fresh);
        let verdict = listening.gate.feed(&listening.fresh, level);
        listening.samples.append(&mut listening.fresh);
        emit(&Event::Level {
            value: (level * 100.0).round() / 100.0,
        });
        match verdict {
            Verdict::Continue => {}
            Verdict::Over => self.stop(),
            Verdict::Blocked => {
                self.listening = None;
                emit(&Event::Error(Failure::new(
                    ErrorKind::MicrophoneBlocked,
                    "the microphone delivers only silence; the system may block access to it",
                )));
            }
        }
    }

    /// Handles one message; `false` when the process should end.
    fn handle(&mut self, message: Message) -> bool {
        match message {
            Message::Command(Command::Start { languages }) => self.start(languages),
            Message::Command(Command::Stop) => self.stop(),
            Message::Command(Command::Cancel) => {
                self.listening = None;
                self.pending = None;
            }
            Message::Closed => return false,
            Message::Fault(fault) => {
                if self.listening.take().is_some() {
                    emit(&Event::Error(fault));
                }
            }
            Message::Prepared(Ok(())) => self.prepared = true,
            Message::Prepared(Err(failure)) => {
                self.listening = None;
                self.pending = None;
                emit(&Event::Error(failure));
            }
            Message::Transcribed { id, result } => {
                if self.pending != Some(id) {
                    return true;
                }
                self.pending = None;
                emit(&match result {
                    Ok(Transcript { text, language }) => Event::Transcript { text, language },
                    Err(failure) => Event::Error(failure),
                });
            }
        }
        true
    }
}

/// Runs until the host closes stdin: `messages` carries the commands, `sender` is its other end
/// (for the microphone's and the worker's replies).
pub(crate) fn run(model_root: &Path, sender: Sender<Message>, messages: &Receiver<Message>) {
    let (jobs, job_queue) = mpsc::channel();
    let replies = sender.clone();
    let folder = model::model_folder(model_root);
    thread::spawn(move || run_worker(&folder, &job_queue, &replies));
    let mut engine = Engine {
        jobs,
        faults: sender,
        listening: None,
        pending: None,
        next_id: 0,
        prepared: false,
    };
    loop {
        let is_listening = engine.listening.is_some();
        match messages.recv_timeout(if is_listening { TICK } else { Duration::MAX }) {
            Ok(message) => {
                if !engine.handle(message) {
                    return;
                }
            }
            Err(RecvTimeoutError::Timeout) => engine.tick(),
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}
