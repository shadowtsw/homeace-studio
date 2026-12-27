import { timingSafeEqual } from "node:crypto";

export type IsSameTokenOptions = {
  given: string;
  expected: string;
};

/** Compares in constant time, so the answer time tells nothing about the token. */
export function isSameToken({ given, expected }: IsSameTokenOptions): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}
