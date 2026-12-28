/** Runs what it is given one after another, as a browser profile needs: it takes only one browser at a time. */
export function createTurns() {
  let last: Promise<unknown> = Promise.resolve();
  return <Result>(run: () => Promise<Result>) => {
    const next = last.then(run);
    last = next.catch(() => {});
    return next;
  };
}
