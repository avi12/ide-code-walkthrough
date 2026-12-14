//! Whisper on the CPU through candle: 16 kHz mono in, text out. Greedy decoding without
//! timestamps, 30-second windows, the language detected (among the host's candidates) per window.

use std::path::Path;

use candle_core::{Device, IndexOp, Tensor, D};
use candle_nn::ops::softmax;
use candle_transformers::models::whisper::{
    self as whisper, audio, quantized_model::Whisper, Config,
};
use candle_transformers::quantized_var_builder::VarBuilder;
use tokenizers::Tokenizer;

use crate::audio::numbers::{to_f64, to_usize};
use crate::model::{CONFIG, TOKENIZER, WEIGHTS};
use crate::whisper::mel::mel_filters;

/// A window whose first token says "no speech" this surely, and whose text is unlikely, is dropped.
const NO_SPEECH_LIKELY: f64 = 0.6;
const UNLIKELY_TEXT: f64 = -1.0;

/// What went wrong, in words for a log.
pub(crate) type Failure = String;

fn failed(error: impl std::fmt::Display) -> Failure {
    error.to_string()
}

/// The text of a recording.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Transcript {
    pub(crate) text: String,
    /// The language of the first window that had speech.
    pub(crate) language: Option<String>,
}

/// A language the model knows: its token and its code (`en`, `he`).
#[derive(Debug, Clone)]
struct Language {
    token: u32,
    code: String,
}

/// The control tokens the decoding needs, read from the vocabulary.
#[derive(Debug)]
struct Tokens {
    start: u32,
    end: u32,
    transcribe: u32,
    no_timestamps: u32,
    no_speech: u32,
    languages: Vec<Language>,
}

fn token(tokenizer: &Tokenizer, text: &str) -> Result<u32, Failure> {
    tokenizer
        .token_to_id(text)
        .ok_or_else(|| format!("the vocabulary has no {text}"))
}

impl Tokens {
    fn read(tokenizer: &Tokenizer) -> Result<Self, Failure> {
        let start = token(tokenizer, whisper::SOT_TOKEN)?;
        let translate = token(tokenizer, whisper::TRANSLATE_TOKEN)?;
        let no_speech = whisper::NO_SPEECH_TOKENS
            .iter()
            .find_map(|text| tokenizer.token_to_id(text))
            .ok_or("the vocabulary has no no-speech token")?;
        // The language tokens sit between the start token and the task tokens
        let languages = (start + 1..translate)
            .filter_map(|id| {
                let text = tokenizer.id_to_token(id)?;
                let code = text.strip_prefix("<|")?.strip_suffix("|>")?.to_owned();
                Some(Language { token: id, code })
            })
            .collect();
        Ok(Self {
            start,
            end: token(tokenizer, whisper::EOT_TOKEN)?,
            transcribe: token(tokenizer, whisper::TRANSCRIBE_TOKEN)?,
            no_timestamps: token(tokenizer, whisper::NO_TIMESTAMPS_TOKEN)?,
            no_speech,
            languages,
        })
    }

    /// The candidates among `codes`, or every language when none of them is known.
    fn candidates(&self, codes: &[String]) -> Vec<Language> {
        let known: Vec<Language> = self
            .languages
            .iter()
            .filter(|language| codes.contains(&language.code))
            .cloned()
            .collect();
        if known.is_empty() {
            return self.languages.clone();
        }
        known
    }
}

/// The decoded text of one window, with what tells speech from noise.
struct Decoded {
    tokens: Vec<u32>,
    no_speech: f64,
    average_log_probability: f64,
}

/// A loaded model, ready to transcribe.
pub(crate) struct Transcriber {
    model: Whisper,
    config: Config,
    tokenizer: Tokenizer,
    tokens: Tokens,
    filters: Vec<f32>,
    /// 0 for a token the text may hold, minus infinity for the rest (the control tokens).
    suppress: Tensor,
    device: Device,
}

impl Transcriber {
    /// Loads the model from the folder `model::ensure` filled.
    pub(crate) fn load(folder: &Path) -> Result<Self, Failure> {
        let device = Device::Cpu;
        let config: Config =
            serde_json::from_slice(&std::fs::read(folder.join(CONFIG.name)).map_err(failed)?)
                .map_err(failed)?;
        let tokenizer = Tokenizer::from_file(folder.join(TOKENIZER.name)).map_err(failed)?;
        let tokens = Tokens::read(&tokenizer)?;
        let weights = VarBuilder::from_gguf(folder.join(WEIGHTS.name), &device).map_err(failed)?;
        let model = Whisper::load(&weights, config.clone()).map_err(failed)?;
        let suppress: Vec<f32> = (0..config.vocab_size)
            .map(|index| {
                let id = u32::try_from(index).unwrap_or(u32::MAX);
                if id > tokens.end || config.suppress_tokens.contains(&id) {
                    f32::NEG_INFINITY
                } else {
                    0.0
                }
            })
            .collect();
        let suppress = Tensor::new(suppress.as_slice(), &device).map_err(failed)?;
        let filters = mel_filters(whisper::SAMPLE_RATE, whisper::N_FFT, config.num_mel_bins);
        Ok(Self {
            model,
            config,
            tokenizer,
            tokens,
            filters,
            suppress,
            device,
        })
    }

    /// The text of `samples` (16 kHz mono); `languages` are the candidate codes, as in `start`.
    pub(crate) fn transcribe(
        &mut self,
        samples: &[f32],
        languages: &[String],
    ) -> Result<Transcript, Failure> {
        let mel = audio::pcm_to_mel(&self.config, samples, &self.filters);
        let mel_bins = self.config.num_mel_bins;
        let frames = mel.len() / mel_bins;
        let mel = Tensor::from_vec(mel, (1, mel_bins, frames), &self.device).map_err(failed)?;
        let content_frames = samples.len() / whisper::HOP_LENGTH;
        let candidates = self.tokens.candidates(languages);

        let mut text = String::new();
        let mut language = None;
        let mut seek = 0;
        while seek < content_frames {
            let size = whisper::N_FRAMES.min(frames - seek);
            let window = mel.narrow(2, seek, size).map_err(failed)?;
            seek += whisper::N_FRAMES;
            let features = self.model.encoder.forward(&window, true).map_err(failed)?;
            let spoken = self.detect(&features, &candidates)?;
            let decoded = self.decode(&features, spoken.token)?;
            if decoded.no_speech > NO_SPEECH_LIKELY
                && decoded.average_log_probability < UNLIKELY_TEXT
            {
                continue;
            }
            let piece = self
                .tokenizer
                .decode(&decoded.tokens, true)
                .map_err(failed)?;
            let piece = piece.trim();
            if piece.is_empty() {
                continue;
            }
            if !text.is_empty() {
                text.push(' ');
            }
            text.push_str(piece);
            language.get_or_insert(spoken.code);
        }
        Ok(Transcript { text, language })
    }

    /// The likeliest of `candidates` for a window.
    fn detect(&mut self, features: &Tensor, candidates: &[Language]) -> Result<Language, Failure> {
        let fallback = || candidates.first().cloned().ok_or("no languages");
        if candidates.len() < 2 {
            return fallback().map_err(failed);
        }
        let start = Tensor::new(&[[self.tokens.start]], &self.device).map_err(failed)?;
        let hidden = self
            .model
            .decoder
            .forward(&start, features, true)
            .map_err(failed)?;
        let logits = self
            .model
            .decoder
            .final_linear(&hidden.i(..1).map_err(failed)?)
            .and_then(|logits| logits.i(0)?.i(0))
            .map_err(failed)?;
        let ids: Vec<u32> = candidates.iter().map(|language| language.token).collect();
        let ids = Tensor::new(ids.as_slice(), &self.device).map_err(failed)?;
        let best = logits
            .index_select(&ids, 0)
            .and_then(|scores| scores.argmax(D::Minus1)?.to_scalar::<u32>())
            .map_err(failed)?;
        candidates
            .get(to_usize(best))
            .cloned()
            .map_or_else(|| fallback().map_err(failed), Ok)
    }

    fn decode(&mut self, features: &Tensor, language: u32) -> Result<Decoded, Failure> {
        let prompt = [
            self.tokens.start,
            language,
            self.tokens.transcribe,
            self.tokens.no_timestamps,
        ];
        let mut tokens = prompt.to_vec();
        let longest = self.config.max_target_positions / 2;
        let mut no_speech = 0.0;
        let mut log_probability = 0.0;
        for step in 0..longest {
            let input = Tensor::new(tokens.as_slice(), &self.device)
                .and_then(|input| input.unsqueeze(0))
                .map_err(failed)?;
            let hidden = self
                .model
                .decoder
                .forward(&input, features, step == 0)
                .map_err(failed)?;
            if step == 0 {
                let first = self
                    .model
                    .decoder
                    .final_linear(&hidden.i(..1).map_err(failed)?)
                    .and_then(|logits| logits.i(0)?.i(0))
                    .and_then(|logits| softmax(&logits, 0))
                    .and_then(|probabilities| {
                        probabilities
                            .i(to_usize(self.tokens.no_speech))?
                            .to_scalar::<f32>()
                    })
                    .map_err(failed)?;
                no_speech = f64::from(first);
            }
            let (_, length, _) = hidden.dims3().map_err(failed)?;
            let logits = self
                .model
                .decoder
                .final_linear(&hidden.i((..1, length - 1..)).map_err(failed)?)
                .and_then(|logits| logits.i(0)?.i(0)?.broadcast_add(&self.suppress))
                .map_err(failed)?;
            let next = logits
                .argmax(D::Minus1)
                .and_then(|best| best.to_scalar::<u32>())
                .map_err(failed)?;
            if next == self.tokens.end || tokens.len() >= self.config.max_target_positions {
                break;
            }
            let probability = softmax(&logits, D::Minus1)
                .and_then(|probabilities| probabilities.i(to_usize(next))?.to_scalar::<f32>())
                .map_err(failed)?;
            log_probability += f64::from(probability).ln();
            tokens.push(next);
        }
        let text_tokens = tokens.split_off(prompt.len());
        let count = to_f64(text_tokens.len().max(1));
        Ok(Decoded {
            tokens: text_tokens,
            no_speech,
            average_log_probability: log_probability / count,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A real model on a real recording: `SPEECH_MODEL_DIR` is a folder `model::ensure` filled,
    /// `SPEECH_SAMPLE` raw little-endian f32 samples at 16 kHz mono (as ffmpeg's `-f f32le -ar
    /// 16000 -ac 1` writes), `SPEECH_LANGUAGES` optional comma-separated codes.
    #[test]
    #[ignore = "needs the downloaded model and a recording"]
    fn transcribes_a_recording() {
        let folder = std::env::var("SPEECH_MODEL_DIR").unwrap();
        let bytes = std::fs::read(std::env::var("SPEECH_SAMPLE").unwrap()).unwrap();
        let samples: Vec<f32> = bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|chunk| f32::from_le_bytes(*chunk))
            .collect();
        let languages: Vec<String> = std::env::var("SPEECH_LANGUAGES").map_or_else(
            |_| Vec::new(),
            |codes| codes.split(',').map(str::to_owned).collect(),
        );
        let mut transcriber =
            Transcriber::load(&crate::model::model_folder(Path::new(&folder))).unwrap();
        let started = std::time::Instant::now();
        let transcript = transcriber.transcribe(&samples, &languages).unwrap();
        println!(
            "[{:?}] {} ({:?})",
            transcript.language,
            transcript.text,
            started.elapsed()
        );
        assert_ne!(transcript.text, "");
    }
}
