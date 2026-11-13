declare const brand: unique symbol;

/** A value of type [T] that is known to be a [Name]: a plain `string` or `number` cannot be passed in its place. */
export type Brand<T, Name extends string> = T & { readonly [brand]: Name };

/** Result of a check that can fail, instead of a null that means two things. */
export type Result<T, E = string> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly ok: false;
      readonly error: E;
    };

export const ok = <T>(value: T) =>
  ({
    ok: true,
    value
  }) satisfies Result<T, never>;
export const fail = <E>(error: E) =>
  ({
    ok: false,
    error
  }) satisfies Result<never, E>;
