import { isRecord } from "@/utils/record";

import { readUser, type SessionUser } from "./session";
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
  /** `false`: devices of a scene trial may still be switched, and every tab says so. */
  | { type: typeof TAB_MESSAGE.loggedOut; areScenesBack: boolean }
  /** "Is anything not saved yet?"; only a tab with such work answers, with the question's ID. */
  | { type: typeof TAB_MESSAGE.askUnsaved; id: string }
  /** With whose work it is: the tab may still be another user's (`authStore`, "otherUser"). */
  | { type: typeof TAB_MESSAGE.hasUnsaved; id: string; user: SessionUser };

const MAX_ID_LENGTH = 64;

/** Builds a fresh message with only the known fields; anything else is none. */
export function readTabMessage(value: unknown): TabMessage | null {
  if (!isRecord(value)) return null;

  const { type, key, id, user, areScenesBack } = value;
  if (type === TAB_MESSAGE.loggedOut) return { type, areScenesBack: areScenesBack !== false };
  if (type === TAB_MESSAGE.loggedIn) return { type, key: isSessionKey(key) ? key : null };
  if (typeof id !== "string" || id.length > MAX_ID_LENGTH) return null;
  if (type === TAB_MESSAGE.askUnsaved) return { type, id };
  if (type !== TAB_MESSAGE.hasUnsaved) return null;
  const owner = isRecord(user) ? readUser(user) : null;

  return owner && { type, id, user: owner };
}
