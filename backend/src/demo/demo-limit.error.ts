/**
 * The invented home of the demo is full (`DEMO_LIMITS`). The API answers it with
 * `409 DEMO_LIMIT_REACHED` (`common/api/api-exception.filter.ts`), whichever way it was hit.
 */
export class DemoLimitError extends Error {
  /** @param what - What is full, for the log, e.g. "entries" or "areas". */
  constructor(readonly what: string) {
    super(`Demo: the invented home holds no more ${what}`);
    this.name = "DemoLimitError";
  }
}
