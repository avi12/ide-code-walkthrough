// The line shown while an agent searches: its words, then the pattern, which a surface sets apart as code.
const SEARCHING = "Searching for ";

export function searchProgress(pattern: string) {
  return `${SEARCHING}${pattern}`;
}

/** The words of a progress line, and the search pattern when it is one. */
export function splitProgress(progress: string) {
  const isSearch = progress.startsWith(SEARCHING);
  return {
    words: isSearch ? SEARCHING.trimEnd() : progress,
    pattern: isSearch ? progress.slice(SEARCHING.length) : undefined
  };
}
