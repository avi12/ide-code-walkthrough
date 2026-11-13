declare const brand: unique symbol;

/** A value of type [T] that is known to be a [Name]: a plain `string` or `number` cannot be passed in its place. */
export type Brand<T, Name extends string> = T & { readonly [brand]: Name };

/** Result of a check that can fail, instead of a null that means two things. */
export type Result<T, Failure = string> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly ok: false;
      readonly error: Failure;
    };

export function ok<T>(value: T) {
  return {
    ok: true,
    value
  } satisfies Result<T, never>;
}
export function fail<Failure>(error: Failure) {
  return {
    ok: false,
    error
  } satisfies Result<never, Failure>;
}
