//! Whisper's mel filter bank, computed rather than shipped: librosa's `mel(sr=16000, n_fft=400,
//! n_mels=N)` with the Slaney scale and area normalisation, which `OpenAI`'s `mel_filters.npz` holds.

use crate::audio::numbers::{to_f32, to_f64};

/// Below 1 kHz the Slaney scale is linear: this many Hz per mel.
const LINEAR_HZ_PER_MEL: f64 = 200.0 / 3.0;
/// Where the scale turns logarithmic.
const LOG_START_HZ: f64 = 1_000.0;
const LOG_START_MEL: f64 = LOG_START_HZ / LINEAR_HZ_PER_MEL;
/// ln(6.4) / 27: the log part's step.
fn log_step() -> f64 {
    6.4_f64.ln() / 27.0
}

fn hz_to_mel(hertz: f64) -> f64 {
    if hertz < LOG_START_HZ {
        return hertz / LINEAR_HZ_PER_MEL;
    }
    LOG_START_MEL + (hertz / LOG_START_HZ).ln() / log_step()
}

fn mel_to_hz(mel: f64) -> f64 {
    if mel < LOG_START_MEL {
        return mel * LINEAR_HZ_PER_MEL;
    }
    LOG_START_HZ * (log_step() * (mel - LOG_START_MEL)).exp()
}

/// `mels` triangular filters over the `fft_size / 2 + 1` bins of an FFT at `sample_rate`, row
/// after row, as candle's `pcm_to_mel` takes them.
pub(crate) fn mel_filters(sample_rate: usize, fft_size: usize, mels: usize) -> Vec<f32> {
    let bins = fft_size / 2 + 1;
    let nyquist = to_f64(sample_rate) / 2.0;
    let bin_hz: Vec<f64> = (0..bins)
        .map(|bin| to_f64(bin) * nyquist / to_f64(bins - 1))
        .collect();
    let top_mel = hz_to_mel(nyquist);
    let edges: Vec<f64> = (0..mels + 2)
        .map(|index| mel_to_hz(top_mel * to_f64(index) / to_f64(mels + 1)))
        .collect();

    let mut filters = Vec::with_capacity(mels * bins);
    for window in edges.windows(3) {
        let [low, centre, high] = window else {
            continue;
        };
        let area = 2.0 / (high - low);
        filters.extend(bin_hz.iter().map(|hertz| {
            let rising = (hertz - low) / (centre - low);
            let falling = (high - hertz) / (high - centre);
            to_f32(rising.min(falling).max(0.0) * area)
        }));
    }
    filters
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whisper_has_eighty_rows_of_two_hundred_and_one_bins() {
        assert_eq!(mel_filters(16_000, 400, 80).len(), 80 * 201);
        assert_eq!(mel_filters(16_000, 400, 128).len(), 128 * 201);
    }

    #[test]
    fn the_scale_is_linear_then_logarithmic_and_round_trips() {
        assert!((hz_to_mel(1_000.0) - 15.0).abs() < 1e-9);
        assert!((hz_to_mel(500.0) - 7.5).abs() < 1e-9);
        for hertz in [0.0, 300.0, 999.0, 1_000.0, 4_000.0, 8_000.0] {
            assert!(
                (mel_to_hz(hz_to_mel(hertz)) - hertz).abs() < 1e-6,
                "{hertz}"
            );
        }
    }

    #[test]
    fn spot_values_match_openais_bank() {
        // From OpenAI's mel_filters.npz (mel_80), as candle's examples ship it
        let filters = mel_filters(16_000, 400, 80);
        let value = |row: usize, bin: usize| filters[row * 201 + bin];
        assert!(
            (value(0, 1) - 0.024_862_595).abs() < 1e-6,
            "{}",
            value(0, 1)
        );
        assert!(
            (value(40, 43) - 0.014_735_566).abs() < 1e-6,
            "{}",
            value(40, 43)
        );
        assert!(value(0, 0).abs() < 1e-9);
        assert!(value(79, 200).abs() < 1e-9);
        assert!(value(10, 5).abs() < 1e-9);
    }
}
