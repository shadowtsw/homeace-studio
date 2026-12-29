/**
 * Runs tasks one after the other per device: a way back and a new trial of the same lamp never
 * overlap, while other devices do not wait. A task takes its place on all its devices at once, so
 * two tasks can never wait for each other.
 */
export class DeviceQueue {
  /** Per device: the end of its last task; never rejects. */
  private readonly tails = new Map<string, Promise<void>>();

  run<T>({
    deviceIds,
    task,
  }: {
    deviceIds: readonly string[];
    task: () => Promise<T>;
  }): Promise<T> {
    const result = Promise.all(deviceIds.map((id) => this.tails.get(id) ?? Promise.resolve())).then(
      task,
    );
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    for (const id of deviceIds) this.tails.set(id, tail);
    void tail.then(() => {
      for (const id of deviceIds) if (this.tails.get(id) === tail) this.tails.delete(id);
    });

    return result;
  }

  /** How many devices have a task (tests, and nothing piles up). */
  get size(): number {
    return this.tails.size;
  }
}
