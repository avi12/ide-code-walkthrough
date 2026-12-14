import { FileSystemObserver, findFileByPath } from "intellij-svelte/web-apis";

/** One file watched with the web's `FileSystemObserver`; a stop before the file was found still stops it. */
export function watchFile({ path, onChange }: { path: string; onChange: () => void }) {
  let isStopped = false;
  const observer = new FileSystemObserver(onChange);

  async function observe() {
    const handle = await findFileByPath(path);
    const isWanted = handle !== null && !isStopped;
    if (!isWanted) {
      return;
    }

    await observer.observe(handle);

    if (isStopped) {
      observer.disconnect();
    }
  }

  // A file that cannot be watched is only not marked stale
  void observe().catch(() => undefined);
  return () => {
    isStopped = true;
    observer.disconnect();
  };
}
