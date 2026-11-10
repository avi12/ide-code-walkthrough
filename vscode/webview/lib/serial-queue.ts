/** Runs jobs one at a time in the order they were added, whether or not an earlier one fails. */
export function createSerialQueue(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return job => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
}
