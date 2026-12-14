//! The default microphone through cpal (WASAPI, `CoreAudio`, ALSA): its samples are mixed down to
//! mono on the audio thread and handed over through a lock-free ring, so that thread never waits
//! or allocates.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample, Stream, StreamConfig};

use crate::audio::numbers::{to_f32, to_f64};
use crate::protocol::ErrorKind;

/// Seconds of audio the ring holds before the engine drains it; it drains ten times a second.
const RING_SECONDS: usize = 2;

/// Why the microphone could not be opened, or why it stopped.
#[derive(Debug, Clone)]
pub(crate) struct CaptureError {
    pub(crate) kind: ErrorKind,
    pub(crate) message: String,
}

fn capture_error(error: &cpal::Error) -> CaptureError {
    let kind = match error.kind() {
        cpal::ErrorKind::PermissionDenied => ErrorKind::MicrophoneBlocked,
        cpal::ErrorKind::DeviceNotAvailable => ErrorKind::NoMicrophone,
        _ => ErrorKind::MicrophoneFailed,
    };
    CaptureError {
        kind,
        message: error.to_string(),
    }
}

/// Whether a stream error ends the recording: a glitch, a rerouted default device or a refused
/// real-time priority leave it running.
fn is_fatal(kind: cpal::ErrorKind) -> bool {
    !matches!(
        kind,
        cpal::ErrorKind::Xrun | cpal::ErrorKind::DeviceChanged | cpal::ErrorKind::RealtimeDenied
    )
}

/// An open microphone; recording stops when it is dropped.
pub(crate) struct Recording {
    _stream: Stream,
    samples: rtrb::Consumer<f32>,
    rate: u32,
}

impl Recording {
    /// The device's rate, which the samples are at.
    pub(crate) fn rate(&self) -> u32 {
        self.rate
    }

    /// Moves the samples recorded since the last call to the end of `into`.
    pub(crate) fn drain(&mut self, into: &mut Vec<f32>) {
        let available = self.samples.slots();
        let Ok(chunk) = self.samples.read_chunk(available) else {
            return;
        };
        let (first, second) = chunk.as_slices();
        into.extend_from_slice(first);
        into.extend_from_slice(second);
        chunk.commit_all();
    }
}

/// Averages each frame of `data` (interleaved, `channels` wide) into one sample on `ring`; a full
/// ring drops the rest rather than block the audio thread.
fn push_mono<T>(data: &[T], channels: usize, ring: &mut rtrb::Producer<f32>)
where
    T: SizedSample,
    f32: FromSample<T>,
{
    let scale = 1.0 / to_f32(to_f64(channels.max(1)));
    for frame in data.chunks(channels.max(1)) {
        let sum: f32 = frame
            .iter()
            .map(|sample| <f32 as FromSample<T>>::from_sample_(*sample))
            .sum();
        if ring.push(sum * scale).is_err() {
            return;
        }
    }
}

fn build<T, F>(
    device: &cpal::Device,
    config: StreamConfig,
    mut ring: rtrb::Producer<f32>,
    on_fault: F,
) -> Result<Stream, cpal::Error>
where
    T: SizedSample,
    f32: FromSample<T>,
    F: FnMut(CaptureError) + Send + 'static,
{
    let mut on_fault = on_fault;
    let channels = usize::from(config.channels);
    device.build_input_stream::<T, _, _>(
        config,
        move |data: &[T], _: &cpal::InputCallbackInfo| push_mono(data, channels, &mut ring),
        move |error| {
            if is_fatal(error.kind()) {
                on_fault(capture_error(&error));
            }
        },
        None,
    )
}

/// Opens the default input device and starts recording; `on_fault` hears a failure while it runs.
pub(crate) fn open(
    on_fault: impl FnMut(CaptureError) + Send + 'static,
) -> Result<Recording, CaptureError> {
    let host = cpal::default_host();
    let device = host.default_input_device().ok_or_else(|| CaptureError {
        kind: ErrorKind::NoMicrophone,
        message: "the system has no input device".to_owned(),
    })?;
    let supported = device
        .default_input_config()
        .map_err(|error| capture_error(&error))?;
    let format = supported.sample_format();
    let config = supported.config();
    let rate = config.sample_rate;
    let capacity = usize::try_from(rate).unwrap_or(usize::MAX / RING_SECONDS) * RING_SECONDS;
    let (producer, consumer) = rtrb::RingBuffer::new(capacity);
    let stream = match format {
        SampleFormat::F32 => build::<f32, _>(&device, config, producer, on_fault),
        SampleFormat::F64 => build::<f64, _>(&device, config, producer, on_fault),
        SampleFormat::I8 => build::<i8, _>(&device, config, producer, on_fault),
        SampleFormat::I16 => build::<i16, _>(&device, config, producer, on_fault),
        SampleFormat::I32 => build::<i32, _>(&device, config, producer, on_fault),
        SampleFormat::U8 => build::<u8, _>(&device, config, producer, on_fault),
        SampleFormat::U16 => build::<u16, _>(&device, config, producer, on_fault),
        SampleFormat::U32 => build::<u32, _>(&device, config, producer, on_fault),
        other => {
            return Err(CaptureError {
                kind: ErrorKind::MicrophoneFailed,
                message: format!("the microphone's sample format {other} is not supported"),
            })
        }
    }
    .map_err(|error| capture_error(&error))?;
    stream.play().map_err(|error| capture_error(&error))?;
    Ok(Recording {
        _stream: stream,
        samples: consumer,
        rate,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glitches_do_not_end_a_recording() {
        assert!(!is_fatal(cpal::ErrorKind::Xrun));
        assert!(!is_fatal(cpal::ErrorKind::DeviceChanged));
        assert!(is_fatal(cpal::ErrorKind::DeviceNotAvailable));
        assert!(is_fatal(cpal::ErrorKind::PermissionDenied));
    }

    #[test]
    fn frames_are_averaged_to_mono() {
        let (mut producer, mut consumer) = rtrb::RingBuffer::new(8);
        push_mono(&[0.5_f32, 0.1, -1.0, 1.0], 2, &mut producer);
        assert!((consumer.pop().unwrap() - 0.3).abs() < 1e-6);
        assert!(consumer.pop().unwrap().abs() < 1e-6);
        assert!(consumer.pop().is_err());
    }

    #[test]
    fn integer_samples_are_scaled_and_a_full_ring_drops_the_rest() {
        let (mut producer, mut consumer) = rtrb::RingBuffer::new(2);
        push_mono(&[i16::MAX, 0, i16::MIN], 1, &mut producer);
        assert!((consumer.pop().unwrap() - 1.0).abs() < 1e-3);
        assert!(consumer.pop().unwrap().abs() < 1e-6);
        assert!(consumer.pop().is_err());
    }
}
