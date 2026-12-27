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
} as const;

export type TabMessage =
  /** `key` only when the browser's storage took none; else it is read there. */
  | { type: typeof TAB_MESSAGE.loggedIn; key: string | null }
  | { type: typeof TAB_MESSAGE.loggedOut }
  /** "Is anything not saved yet?"; only a tab with such work answers, with the question's ID. */
  | { type: typeof TAB_MESSAGE.askUnsaved; id: string }
  | { type: typeof TAB_MESSAGE.hasUnsaved; id: string };

const MAX_ID_LENGTH = 64;

/** Builds a fresh message with only the known fields; anything else is none. */
export function readTabMessage(value: unknown): TabMessage | null {
  if (typeof value !== "object" || value === null) return null;

  const { type, key, id } = value as Record<string, unknown>;
  if (type === TAB_MESSAGE.loggedOut) return { type };
  if (type === TAB_MESSAGE.loggedIn) return { type, key: isSessionKey(key) ? key : null };
  if (type === TAB_MESSAGE.askUnsaved || type === TAB_MESSAGE.hasUnsaved) {
    return typeof id === "string" && id.length <= MAX_ID_LENGTH ? { type, id } : null;
  }

  return null;
}
