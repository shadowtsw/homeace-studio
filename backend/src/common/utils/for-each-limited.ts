/** Runs `task` for every item, at most `limit` of them at a time. */
export async function forEachLimited<T>({
  items,
  limit,
  task,
}: {
  items: readonly T[];
  limit: number;
  task: (item: T) => Promise<void>;
}): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const item = items[next];
      next++;
      await task(item);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
