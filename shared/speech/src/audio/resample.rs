//! Rate conversion with a windowed-sinc low-pass: polyphase, so each output sample costs one dot
//! product over a precomputed table and no trigonometry.

use std::f64::consts::PI;

use crate::audio::numbers::{to_f32, to_f64, to_usize};

/// Zero crossings of the sinc on each side of the centre: the filter's steepness.
const ZERO_CROSSINGS: f64 = 8.0;
/// The pass band ends a little below the lower Nyquist frequency, so the roll-off stays out of it.
const ROLLOFF: f64 = 0.94;

const fn greatest_common_divisor(mut first: u64, mut second: u64) -> u64 {
    while second != 0 {
        let rest = first % second;
        first = second;
        second = rest;
    }
    first
}

/// Hann window over `[-1, 1]`.
fn window(position: f64) -> f64 {
    if position.abs() >= 1.0 {
        return 0.0;
    }
    f64::midpoint(1.0, (PI * position).cos())
}

fn sinc(value: f64) -> f64 {
    if value.abs() < f64::EPSILON {
        return 1.0;
    }
    (PI * value).sin() / (PI * value)
}

/// The filter: one row of `taps` weights per phase; row `p` weighs the inputs around an output
/// that falls `p / phases` of the way past an input sample.
struct Polyphase {
    taps: usize,
    weights: Vec<f32>,
}

impl Polyphase {
    fn new(phases: u64, cutoff: f64) -> Self {
        let half = to_usize((ZERO_CROSSINGS / cutoff).ceil()).max(1);
        let taps = half * 2;
        let half_width = to_f64(half);
        let mut weights = Vec::with_capacity(to_usize(to_f64(taps) * to_f64(phases)));
        for phase in 0..phases {
            let fraction = to_f64(phase) / to_f64(phases);
            let mut row: Vec<f64> = (0..taps)
                .map(|tap| {
                    // tap `half - 1` is the input just before the output, `half` the one after
                    let distance = to_f64(tap) - (half_width - 1.0) - fraction;
                    cutoff * sinc(cutoff * distance) * window(distance / half_width)
                })
                .collect();
            // Unit gain at DC whatever the phase, so a constant stays that constant
            let sum: f64 = row.iter().sum();
            if sum.abs() > f64::EPSILON {
                for weight in &mut row {
                    *weight /= sum;
                }
            }
            weights.extend(row.into_iter().map(to_f32));
        }
        Self { taps, weights }
    }
}

/// `input` at `from_rate` as `to_rate`; mono samples in, mono samples out.
pub(crate) fn resample(input: &[f32], from_rate: u32, to_rate: u32) -> Vec<f32> {
    if from_rate == to_rate || input.is_empty() || from_rate == 0 || to_rate == 0 {
        return input.to_vec();
    }
    let divisor = greatest_common_divisor(u64::from(from_rate), u64::from(to_rate));
    let phases = u64::from(to_rate) / divisor;
    let step = u64::from(from_rate) / divisor;
    let cutoff = (f64::from(to_rate) / f64::from(from_rate)).min(1.0) * ROLLOFF;
    let filter = Polyphase::new(phases, cutoff);
    let half = filter.taps / 2;

    let input_length = u64::try_from(input.len()).unwrap_or(u64::MAX);
    let output_length = to_usize(to_f64(input_length) * f64::from(to_rate) / f64::from(from_rate));
    let mut output = Vec::with_capacity(output_length);
    let (mut base, mut phase) = (0_usize, 0_u64);
    for _ in 0..output_length {
        let row_start = to_usize(phase) * filter.taps;
        let row = filter
            .weights
            .get(row_start..row_start + filter.taps)
            .unwrap_or_default();
        // The window of inputs around the output; samples before the start or past the end are 0
        let first = (base + 1).checked_sub(half);
        let sample = if let Some(first) = first {
            row.iter()
                .zip(input.iter().skip(first))
                .map(|(weight, value)| weight * value)
                .sum()
        } else {
            let missing = half - (base + 1);
            row.iter()
                .skip(missing)
                .zip(input)
                .map(|(weight, value)| weight * value)
                .sum()
        };
        output.push(sample);
        phase += step;
        while phase >= phases {
            phase -= phases;
            base += 1;
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(frequency: f64, rate: u32, seconds: f64) -> Vec<f32> {
        let count = to_usize(f64::from(rate) * seconds);
        (0..count)
            .map(|index| to_f32((2.0 * PI * frequency * to_f64(index) / f64::from(rate)).sin()))
            .collect()
    }

    fn rms(samples: &[f32]) -> f32 {
        (samples.iter().map(|value| value * value).sum::<f32>() / to_f32(to_f64(samples.len())))
            .sqrt()
    }

    #[test]
    fn the_same_rate_is_a_copy() {
        let input = [0.1, -0.2, 0.3];
        assert_eq!(resample(&input, 16_000, 16_000), input);
    }

    #[test]
    fn the_length_follows_the_ratio() {
        assert_eq!(resample(&vec![0.0; 48_000], 48_000, 16_000).len(), 16_000);
        assert_eq!(resample(&vec![0.0; 44_100], 44_100, 16_000).len(), 16_000);
        assert_eq!(resample(&vec![0.0; 8_000], 8_000, 16_000).len(), 16_000);
    }

    #[test]
    fn a_constant_stays_constant_away_from_the_edges() {
        let output = resample(&vec![0.5; 44_100], 44_100, 16_000);
        for value in &output[100..output.len() - 100] {
            assert!((value - 0.5).abs() < 1e-3, "{value}");
        }
    }

    #[test]
    fn speech_band_tones_pass_and_tones_above_the_new_nyquist_are_removed() {
        let kept = resample(&sine(1_000.0, 48_000, 1.0), 48_000, 16_000);
        let kept_rms = rms(&kept[200..kept.len() - 200]);
        assert!(
            (kept_rms - std::f32::consts::FRAC_1_SQRT_2).abs() < 0.02,
            "{kept_rms}"
        );

        let removed = resample(&sine(12_000.0, 48_000, 1.0), 48_000, 16_000);
        let removed_rms = rms(&removed[200..removed.len() - 200]);
        assert!(removed_rms < 0.02, "{removed_rms}");
    }

    #[test]
    fn upsampling_keeps_the_tone() {
        let output = resample(&sine(440.0, 8_000, 1.0), 8_000, 16_000);
        let level = rms(&output[200..output.len() - 200]);
        assert!(
            (level - std::f32::consts::FRAC_1_SQRT_2).abs() < 0.02,
            "{level}"
        );
    }
}
