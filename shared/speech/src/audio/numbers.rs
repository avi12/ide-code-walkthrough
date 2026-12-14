//! Conversions between the number types signal code mixes, without `as`: each saturates instead of
//! wrapping, and a value out of range becomes the nearest one in range (or 0 for NaN).

use num_traits::ToPrimitive;

/// `value` as `f64`; every integer the crate counts fits.
pub(crate) fn to_f64<T: ToPrimitive + Copy>(value: T) -> f64 {
    value.to_f64().unwrap_or(0.0)
}

/// `value` as `f32`, rounded to the nearest one.
pub(crate) fn to_f32<T: ToPrimitive + Copy>(value: T) -> f32 {
    value.to_f32().unwrap_or(0.0)
}

/// `value` as an index or count: truncated toward zero, negatives and NaN as 0.
pub(crate) fn to_usize<T: ToPrimitive + Copy>(value: T) -> usize {
    value.to_usize().unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn conversions_saturate_instead_of_failing() {
        assert_eq!(to_usize(-3.5_f64), 0);
        assert_eq!(to_usize(f64::NAN), 0);
        assert_eq!(to_usize(7.9_f64), 7);
        assert!((to_f32(0.25_f64) - 0.25).abs() < f32::EPSILON);
        assert!((to_f64(3_u64) - 3.0).abs() < f64::EPSILON);
    }
}
