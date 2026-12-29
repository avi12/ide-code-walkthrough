//! What the crates that hear and play sound share: rate conversion, and number conversions that
//! saturate instead of wrapping.

mod numbers;
mod resample;

pub use numbers::{to_f32, to_f64, to_usize};
pub use resample::resample;
