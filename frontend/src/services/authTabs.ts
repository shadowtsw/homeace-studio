import { ownName } from "@/utils/auth/ownFolder";

import { isSessionKey } from "./sessionKey";

/**
 * What the tabs of one browser tell each other about the login in HomeAce's own container
 * (docs/features/docker-login.md): they share the cookie and the key, so a login or a logout in one
 * concerns all.
 */
const AUTH_CHANNEL = "homeace.auth";

/** A tab answers within a few milliseconds; one that sleeps (frozen by the browser) never does. */
export const UNSAVED_ANSWER_MS = 500;
const MAX_ID_LENGTH = 64;

const TAB_MESSAGE = {
  loggedIn: "loggedIn",
  loggedOut: "loggedOut",
  askUnsaved: "askUnsaved",
  hasUnsaved: "hasUnsaved",
} as const;

type TabMessage =
  /** `key` only when the browser's storage took none; else it is read there. */
  | { type: typeof TAB_MESSAGE.loggedIn; key: string | null }
  | { type: typeof TAB_MESSAGE.loggedOut }
  /** "Is anything not saved yet?"; only a tab with such work answers, with the question's ID. */
  | { type: typeof TAB_MESSAGE.askUnsaved; id: string }
  | { type: typeof TAB_MESSAGE.hasUnsaved; id: string };

export type TabListeners = {
  /** Another tab or the login window logged in; its key when the storage does not hold it. */
  onLoggedIn: (key: string | null) => void;
  onLoggedOut: () => void;
};

let channel: BroadcastChannel | null = null;
let unsavedCheck: (() => boolean) | null = null;
/** The own question that waits for an answer. */
let question: { id: string; onYes: () => void } | null = null;

/** Starts listening, once; without BroadcastChannel (very old browsers) every tab is on its own. */
export function listenToTabs(listeners: TabListeners): void {
  if (channel || typeof BroadcastChannel === "undefined") return;

  channel = new BroadcastChannel(ownName(AUTH_CHANNEL));
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = readTabMessage(event.data);
    if (message) hear({ message, listeners });
  };
}

function hear({ message, listeners }: { message: TabMessage; listeners: TabListeners }): void {
  switch (message.type) {
    case TAB_MESSAGE.loggedIn:
      listeners.onLoggedIn(message.key);
      break;
    case TAB_MESSAGE.loggedOut:
      listeners.onLoggedOut();
      break;
    case TAB_MESSAGE.askUnsaved:
      if (hasUnsavedWorkHere()) send({ type: TAB_MESSAGE.hasUnsaved, id: message.id });
      break;
    case TAB_MESSAGE.hasUnsaved:
      if (question?.id === message.id) question.onYes();
      break;
  }
}

export function stopListeningToTabs(): void {
  channel?.close();
  channel = null;
}

export function tellLoggedIn(key: string | null): void {
  send({ type: TAB_MESSAGE.loggedIn, key });
}

export function tellLoggedOut(): void {
  send({ type: TAB_MESSAGE.loggedOut });
}

/**
 * The studio page says how to find out whether this tab has unsaved work (`useUnsavedWork`); a page
 * without the studio, e.g. the login page, has none.
 *
 * @returns Takes it back, when the studio page goes away.
 */
export function provideUnsavedCheck(check: () => boolean): () => void {
  unsavedCheck = check;

  return () => {
    if (unsavedCheck === check) unsavedCheck = null;
  };
}

export function hasUnsavedWorkHere(): boolean {
  return unsavedCheck?.() ?? false;
}

/**
 * Asks the other tabs whether one of them has unsaved work: true with the first yes, false when none
 * came within {@link UNSAVED_ANSWER_MS}.
 */
export function askTabsForUnsavedWork(): Promise<boolean> {
  if (!channel) return Promise.resolve(false);

  return new Promise((resolve) => {
    // Only tells questions apart; crypto.randomUUID is missing over plain http
    const id = Math.random().toString(36).slice(2);
    const finish = (isYes: boolean): void => {
      clearTimeout(timer);
      if (question?.id === id) question = null;
      resolve(isYes);
    };
    const timer = setTimeout(() => finish(false), UNSAVED_ANSWER_MS);
    question = { id, onYes: () => finish(true) };
    send({ type: TAB_MESSAGE.askUnsaved, id });
  });
}

function send(message: TabMessage): void {
  channel?.postMessage(message);
}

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
