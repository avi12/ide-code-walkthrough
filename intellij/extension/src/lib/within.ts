/** Settles with [promise]'s value, or with [fallback] when it rejects or takes longer than [timeoutMs]. */
export function within<T, TFallback>({
  timeoutMs,
  promise,
  fallback
}: {
  timeoutMs: number;
  promise: Promise<T>;
  fallback: TFallback;
}) {
  return new Promise<T | TFallback>(resolve => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}
