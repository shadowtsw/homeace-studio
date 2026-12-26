import type { Raw } from "./context";

export type KeyInOptions = {
  raw: Raw;
  keys: string[];
};

/** The first of these keys the config uses; the first one when none is set. */
export const keyIn = ({ raw, keys }: KeyInOptions): string =>
  keys.find((key) => key in raw) ?? keys[0] ?? "";
