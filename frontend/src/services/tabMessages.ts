import { isSessionKey } from "./sessionKey";

/**
 * The words of the tabs' channel in HomeAce's own container (`authTabs.ts`), and how they are read:
 * strictly, into a fresh message.
 */
export const TAB_MESSAGE = {
  loggedIn: "loggedIn",
  loggedOut: "loggedOut",
  askUnsaved: "askUnsaved",
  hasUnsaved: "hasUnsaved",
  putBack: "putBack",
  puttingBack: "puttingBack",
  putBackDone: "putBackDone",
} as const;

export type TabMessage =
  /** `key` only when the browser's storage took none; else it is read there. */
  | { type: typeof TAB_MESSAGE.loggedIn; key: string | null }
  | { type: typeof TAB_MESSAGE.loggedOut }
  /** "Is anything not saved yet?"; only a tab with such work answers, with the question's ID. */
  | { type: typeof TAB_MESSAGE.askUnsaved; id: string }
  | { type: typeof TAB_MESSAGE.hasUnsaved; id: string }
  /**
   * "The login ends, put back what a scene trial switched"; only a tab with one answers: at once
   * that it does, and again when it is done.
   */
  | { type: PutBackType; id: string };

type PutBackType =
  typeof TAB_MESSAGE.putBack | typeof TAB_MESSAGE.puttingBack | typeof TAB_MESSAGE.putBackDone;

/** The messages that carry nothing but the question's ID. */
const ID_ONLY = [
  TAB_MESSAGE.askUnsaved,
  TAB_MESSAGE.hasUnsaved,
  TAB_MESSAGE.putBack,
  TAB_MESSAGE.puttingBack,
  TAB_MESSAGE.putBackDone,
] as const;

const MAX_ID_LENGTH = 64;

/** Builds a fresh message with only the known fields; anything else is none. */
export function readTabMessage(value: unknown): TabMessage | null {
  if (typeof value !== "object" || value === null) return null;

  const { type, key, id } = value as Record<string, unknown>;
  if (type === TAB_MESSAGE.loggedOut) return { type };
  if (type === TAB_MESSAGE.loggedIn) return { type, key: isSessionKey(key) ? key : null };
  const known = ID_ONLY.find((name) => name === type);

  return known && typeof id === "string" && id.length <= MAX_ID_LENGTH ? { type: known, id } : null;
}
