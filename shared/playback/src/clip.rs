//! The WAV the host wrote: 16-bit samples, mixed down to mono, since all it holds is a voice.

use std::path::Path;

use pcm::{to_f32, to_f64};

/// The samples of a clip, from -1 to 1, one a frame.
#[derive(Debug)]
pub(crate) struct Clip {
    pub(crate) samples: Vec<f32>,
    pub(crate) rate: u32,
}

fn mixed(samples: &[i16], channels: usize) -> Vec<f32> {
    let channels = channels.max(1);
    let scale = 1.0 / (to_f32(to_f64(channels)) * -f32::from(i16::MIN));
    samples
        .chunks(channels)
        .map(|frame| frame.iter().copied().map(f32::from).sum::<f32>() * scale)
        .collect()
}

/// Reads the whole file.
pub(crate) fn read(file: &Path) -> Result<Clip, hound::Error> {
    let reader = hound::WavReader::open(file)?;
    let spec = reader.spec();
    let samples = reader
        .into_samples::<i16>()
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Clip {
        samples: mixed(&samples, usize::from(spec.channels)),
        rate: spec.sample_rate,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channels_are_averaged_and_full_scale_is_one() {
        let samples = mixed(&[i16::MIN, i16::MIN, 0, 16_384], 2);
        assert_eq!(samples, [-1.0, 0.25]);
        assert_eq!(mixed(&[16_384], 1), [0.5]);
    }

    #[test]
    fn a_written_file_reads_back() {
        let file = std::env::temp_dir().join(format!("clip-player-{}.wav", std::process::id()));
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: 24_000,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut writer = hound::WavWriter::create(&file, spec).unwrap();
        for sample in [0_i16, 8_192, -8_192] {
            writer.write_sample(sample).unwrap();
        }
        writer.finalize().unwrap();
        let clip = read(&file).unwrap();
        std::fs::remove_file(&file).unwrap();
        assert_eq!(clip.rate, 24_000);
        assert_eq!(clip.samples, [0.0, 0.25, -0.25]);
    }
}
