import type { HomeSnapshot } from "./home-snapshot.service";

/**
 * One answer per home snapshot: the same snapshot gives the same answer, read once. A failed read is
 * not kept; the next call tries again.
 */
export class PerSnapshot<T> {
  private found: { snapshot: HomeSnapshot; result: Promise<T> } | null = null;

  constructor(private readonly read: (snapshot: HomeSnapshot) => Promise<T>) {}

  of(snapshot: HomeSnapshot): Promise<T> {
    if (this.found?.snapshot !== snapshot) {
      const result = this.read(snapshot);
      this.found = { snapshot, result };
      result.catch(() => {
        if (this.found?.result === result) this.found = null;
      });
    }
    return this.found.result;
  }
}
