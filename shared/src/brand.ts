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

export const ok = <T>(value: T): Result<T, never> => ({
  ok: true,
  value
});
export const fail = <E>(error: E): Result<never, E> => ({
  ok: false,
  error
});
