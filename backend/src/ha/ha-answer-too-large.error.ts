const BYTES_PER_MB = 1024 * 1024;

/**
 * Home Assistant answered with more than the app reads (HA_ANSWER_MAX_BYTES or a narrower limit of
 * the request); the answer was dropped unparsed. The API answers it with `502 HA_ANSWER_TOO_LARGE`
 * for one flow, `502 HA_ANSWER_TOO_LARGE_GENERAL` otherwise (api-exception.filter.ts); a blueprint
 * that grows too large is refused as `limit` instead.
 */
export class HaAnswerTooLargeError extends Error {
  /** The limit in whole MB, for the text ("over 8 MB"). */
  readonly maxMb: number;
  readonly maxBytes: number;

  constructor({ what, maxBytes }: { what: string; maxBytes: number }) {
    super(`Home Assistant answered ${what} with more than ${maxBytes} bytes; not read`);
    this.name = HaAnswerTooLargeError.name;
    this.maxBytes = maxBytes;
    this.maxMb = Math.round(maxBytes / BYTES_PER_MB);
  }
}
