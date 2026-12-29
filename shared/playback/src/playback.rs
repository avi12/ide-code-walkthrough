//! Plays a clip on one device, at the rate and in the format the device runs at, so nothing depends
//! on what a system converts by itself.

use std::sync::mpsc::{self, SyncSender};
use std::thread;
use std::time::Duration;

use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{
    Device, Error, ErrorKind, FromSample, OutputCallbackInfo, SampleFormat, SizedSample, Stream,
    StreamConfig,
};
use pcm::{resample, to_f64};

use crate::clip::Clip;

/// A voice is heard on the front two; the other channels of a surround system stay silent.
const FRONT_CHANNELS: usize = 2;

/// What the audio thread tells the one that waits.
enum Outcome {
    /// The last sample was handed over; it is heard this much later.
    Ended(Duration),
    Failed(Error),
}

/// The samples still to play, at the device's rate.
struct Samples {
    all: Vec<f32>,
    next: usize,
}

impl Samples {
    /// Fills `data` (interleaved, `channels` wide), with silence past the end; answers whether the
    /// clip has ended.
    fn fill<T>(&mut self, data: &mut [T], channels: usize) -> bool
    where
        T: SizedSample + FromSample<f32>,
    {
        for frame in data.chunks_mut(channels.max(1)) {
            let sample = self.all.get(self.next).copied().unwrap_or(0.0);
            self.next = self.next.saturating_add(1);
            for (i, value) in frame.iter_mut().enumerate() {
                *value = T::from_sample(if i < FRONT_CHANNELS { sample } else { 0.0 });
            }
        }
        self.next >= self.all.len()
    }
}

/// Whether a stream error ends the playback: a glitch, a rerouted default device or a refused
/// real-time priority leave it running.
fn is_fatal(kind: ErrorKind) -> bool {
    !matches!(
        kind,
        ErrorKind::Xrun | ErrorKind::DeviceChanged | ErrorKind::RealtimeDenied
    )
}

/// When what this callback wrote has been heard.
fn heard_after(info: &OutputCallbackInfo, frames: usize, rate: u32) -> Duration {
    let timestamp = info.timestamp();
    let length = Duration::from_secs_f64(to_f64(frames) / f64::from(rate.max(1)));
    timestamp.playback.duration_since(timestamp.callback) + length
}

fn build<T>(
    device: &Device,
    config: StreamConfig,
    mut samples: Samples,
    outcomes: SyncSender<Outcome>,
) -> Result<Stream, Error>
where
    T: SizedSample + FromSample<f32>,
{
    let channels = usize::from(config.channels);
    let failures = outcomes.clone();
    device.build_output_stream::<T, _, _>(
        config,
        move |data: &mut [T], info: &OutputCallbackInfo| {
            if samples.fill(data, channels) {
                let frames = data.len() / channels.max(1);
                let ended = Outcome::Ended(heard_after(info, frames, config.sample_rate));
                // Full from the first time on: it has been told
                let _is_told = outcomes.try_send(ended);
            }
        },
        move |error| {
            if is_fatal(error.kind()) {
                // Full only once it ended
                let _is_told = failures.try_send(Outcome::Failed(error));
            }
        },
        None,
    )
}

/// Plays the clip to its end on `device`; an error also when the device goes away meanwhile.
pub(crate) fn play(device: &Device, clip: &Clip) -> Result<(), Error> {
    let supported = device.default_output_config()?;
    let config = supported.config();
    let samples = Samples {
        all: resample(&clip.samples, clip.rate, config.sample_rate),
        next: 0,
    };
    let (sender, outcomes) = mpsc::sync_channel(1);
    let stream = match supported.sample_format() {
        SampleFormat::F32 => build::<f32>(device, config, samples, sender),
        SampleFormat::F64 => build::<f64>(device, config, samples, sender),
        SampleFormat::I8 => build::<i8>(device, config, samples, sender),
        SampleFormat::I16 => build::<i16>(device, config, samples, sender),
        SampleFormat::I24 => build::<cpal::I24>(device, config, samples, sender),
        SampleFormat::I32 => build::<i32>(device, config, samples, sender),
        SampleFormat::U8 => build::<u8>(device, config, samples, sender),
        SampleFormat::U16 => build::<u16>(device, config, samples, sender),
        SampleFormat::U32 => build::<u32>(device, config, samples, sender),
        _ => return Err(Error::new(ErrorKind::UnsupportedConfig)),
    }?;
    stream.play()?;
    match outcomes.recv() {
        Ok(Outcome::Ended(rest)) => {
            thread::sleep(rest);
            Ok(())
        }
        Ok(Outcome::Failed(error)) => Err(error),
        // The stream let go of its callbacks, which only a backend that stopped does
        Err(_) => Err(Error::new(ErrorKind::StreamInvalidated)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_voice_fills_the_front_channels_and_silence_follows_it() {
        let mut samples = Samples {
            all: vec![0.5, -0.5, 0.25],
            next: 0,
        };
        let mut data = [1.0_f32; 8];
        assert!(!samples.fill(&mut data, 4));
        assert_eq!(data, [0.5, 0.5, 0.0, 0.0, -0.5, -0.5, 0.0, 0.0]);
        assert!(samples.fill(&mut data, 4));
        assert_eq!(data, [0.25, 0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);
    }

    #[test]
    fn a_mono_device_gets_the_voice_alone() {
        let mut samples = Samples {
            all: vec![0.5, 1.0],
            next: 0,
        };
        let mut data = [0_i16; 2];
        assert!(samples.fill(&mut data, 1));
        assert_eq!(data, [16_384, 32_767]);
    }

    #[test]
    fn a_device_that_is_gone_ends_the_playback_and_a_glitch_does_not() {
        assert!(is_fatal(ErrorKind::DeviceNotAvailable));
        assert!(is_fatal(ErrorKind::StreamInvalidated));
        assert!(!is_fatal(ErrorKind::Xrun));
    }
}
