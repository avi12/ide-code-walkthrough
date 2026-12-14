//! Loudness for the host's meter, and the gate that ends a recording on its own: after a pause
//! that follows speech, when nothing is said at all, at the length limit, or when the microphone
//! delivers only digital zeros (access blocked).

use std::time::Duration;

use crate::audio::numbers::{to_f32, to_f64, to_usize};

/// The quietest level the meter shows, in dB below full scale; it reads 0 there and 1 at 0 dB.
const METER_FLOOR_DB: f32 = 60.0;
/// A moment louder than this (about -40 dBFS) counts as speech.
const SPEECH_LEVEL: f32 = 0.33;
/// After speech, this much quiet ends the recording.
const PAUSE_AFTER_SPEECH: Duration = Duration::from_millis(2_500);
/// With no speech at all, the recording ends after this long.
const NOTHING_SAID: Duration = Duration::from_secs(12);
/// The longest recording.
const LONGEST: Duration = Duration::from_secs(300);
/// A microphone whose first moments are exact zeros is blocked, not quiet: real ones hiss.
const BLOCKED_CHECK: Duration = Duration::from_millis(1_500);

/// The loudness of `samples` from 0 to 1: their RMS in dB, over the meter's range.
pub(crate) fn level_of(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let mean_square =
        samples.iter().map(|value| value * value).sum::<f32>() / to_f32(to_f64(samples.len()));
    if mean_square <= 0.0 {
        return 0.0;
    }
    let decibels = 10.0 * mean_square.log10();
    ((decibels + METER_FLOOR_DB) / METER_FLOOR_DB).clamp(0.0, 1.0)
}

/// What the gate says after a moment of audio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Verdict {
    /// Keep recording.
    Continue,
    /// Speech came and then a long pause: transcribe.
    PauseAfterSpeech,
    /// Nothing was said for a long time: end with an empty transcript.
    NothingSaid,
    /// The recording reached its longest: transcribe.
    TooLong,
    /// The microphone delivers only zeros: access is blocked.
    Blocked,
}

/// Follows a recording moment by moment, in samples at the device's rate.
#[derive(Debug)]
pub(crate) struct Gate {
    pause_after_speech: usize,
    nothing_said: usize,
    longest: usize,
    blocked_check: usize,
    heard: usize,
    quiet: usize,
    heard_speech: bool,
    heard_sound: bool,
}

fn samples_in(duration: Duration, rate: u32) -> usize {
    to_usize(duration.as_secs_f64() * f64::from(rate))
}

impl Gate {
    pub(crate) fn new(rate: u32) -> Self {
        Self {
            pause_after_speech: samples_in(PAUSE_AFTER_SPEECH, rate),
            nothing_said: samples_in(NOTHING_SAID, rate),
            longest: samples_in(LONGEST, rate),
            blocked_check: samples_in(BLOCKED_CHECK, rate),
            heard: 0,
            quiet: 0,
            heard_speech: false,
            heard_sound: false,
        }
    }

    /// Whether any moment so far was loud enough to be speech.
    pub(crate) fn heard_speech(&self) -> bool {
        self.heard_speech
    }

    /// Takes the next moment and its level (`level_of` of it).
    pub(crate) fn feed(&mut self, samples: &[f32], level: f32) -> Verdict {
        self.heard += samples.len();
        self.heard_sound |= samples.iter().any(|value| *value != 0.0);
        if level >= SPEECH_LEVEL {
            self.heard_speech = true;
            self.quiet = 0;
        } else {
            self.quiet += samples.len();
        }

        if !self.heard_sound && self.heard >= self.blocked_check {
            return Verdict::Blocked;
        }
        if self.heard >= self.longest {
            return Verdict::TooLong;
        }
        if self.heard_speech && self.quiet >= self.pause_after_speech {
            return Verdict::PauseAfterSpeech;
        }
        if !self.heard_speech && self.heard >= self.nothing_said {
            return Verdict::NothingSaid;
        }
        Verdict::Continue
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 1_000;

    fn moment(value: f32) -> Vec<f32> {
        vec![value; 100]
    }

    fn feed(gate: &mut Gate, value: f32, moments: usize) -> Verdict {
        let samples = moment(value);
        let level = level_of(&samples);
        let mut verdict = Verdict::Continue;
        for _ in 0..moments {
            verdict = gate.feed(&samples, level);
        }
        verdict
    }

    #[test]
    fn the_meter_spans_sixty_decibels() {
        assert!(level_of(&[]).abs() < f32::EPSILON);
        assert!(level_of(&[0.0; 10]).abs() < f32::EPSILON);
        assert!((level_of(&[1.0; 10]) - 1.0).abs() < 1e-6);
        assert!((level_of(&[0.001; 10])).abs() < 1e-3);
        assert!((level_of(&[0.031_622_8; 10]) - 0.5).abs() < 1e-3);
    }

    #[test]
    fn a_pause_after_speech_ends_the_recording() {
        let mut gate = Gate::new(RATE);
        assert_eq!(feed(&mut gate, 0.001, 5), Verdict::Continue);
        assert_eq!(feed(&mut gate, 0.2, 10), Verdict::Continue);
        assert!(gate.heard_speech());
        assert_eq!(feed(&mut gate, 0.001, 24), Verdict::Continue);
        assert_eq!(feed(&mut gate, 0.001, 1), Verdict::PauseAfterSpeech);
    }

    #[test]
    fn speech_resets_the_pause() {
        let mut gate = Gate::new(RATE);
        feed(&mut gate, 0.2, 1);
        feed(&mut gate, 0.001, 20);
        feed(&mut gate, 0.2, 1);
        assert_eq!(feed(&mut gate, 0.001, 20), Verdict::Continue);
    }

    #[test]
    fn nothing_said_ends_the_recording_with_no_speech() {
        let mut gate = Gate::new(RATE);
        assert_eq!(feed(&mut gate, 0.001, 119), Verdict::Continue);
        assert_eq!(feed(&mut gate, 0.001, 1), Verdict::NothingSaid);
        assert!(!gate.heard_speech());
    }

    #[test]
    fn exact_zeros_mean_a_blocked_microphone() {
        let mut gate = Gate::new(RATE);
        assert_eq!(feed(&mut gate, 0.0, 14), Verdict::Continue);
        assert_eq!(feed(&mut gate, 0.0, 1), Verdict::Blocked);
    }

    #[test]
    fn talking_on_ends_at_the_limit() {
        let mut gate = Gate::new(RATE);
        assert_eq!(feed(&mut gate, 0.2, 2_999), Verdict::Continue);
        assert_eq!(feed(&mut gate, 0.2, 1), Verdict::TooLong);
    }
}
