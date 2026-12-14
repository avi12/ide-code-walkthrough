/** `run` over every item, at most `limit` at a time, results in item order. */
export async function mapLimit<Item, Output>({
  items,
  limit,
  run
}: {
  items: readonly Item[];
  limit: number;
  run: (item: Item) => Promise<Output>;
}) {
  const results: Output[] = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) {
        results[index] = await run(item);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
