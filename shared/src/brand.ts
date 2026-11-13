declare const brandTag: unique symbol;

/** A value of type [T] that is known to be a [Name]: a plain `string` or `number` cannot be passed in its place. */
export type Brand<T, Name extends string> = T & { readonly [brandTag]: Name };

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

type Unbranded<Branded> = Branded extends string ? string : Branded extends number ? number : never;

/** The one place a plain string or number becomes a brand; every smart constructor goes through here. */
export function brand<Branded extends Brand<string | number, string>>(value: Unbranded<Branded>) {
  return value as Unbranded<Branded> & Branded;
}
/** {@link brand} for a value that may be absent. */
export function brandOptional<Branded extends Brand<string | number, string>>(value: Unbranded<Branded> | undefined) {
  return value === undefined ? undefined : brand<Branded>(value);
}
