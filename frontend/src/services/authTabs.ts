import { ownName } from "@/utils/auth/ownFolder";

import type { SessionUser } from "./session";
import { onNewStoredKey } from "./sessionKey";
import { readTabMessage, TAB_MESSAGE, type TabMessage } from "./tabMessages";

/**
 * What the tabs of one browser tell each other about the login in HomeAce's own container
 * (docs/features/docker-login.md): they share the cookie and the key, so a login or a logout in one
 * concerns all.
 */
const AUTH_CHANNEL = "homeace.auth";

/** A tab answers within a few milliseconds; one that sleeps (frozen by the browser) never does. */
export const TAB_ANSWER_MS = 500;

export type TabListeners = {
  /** Another tab or the login window logged in; its key when the storage does not hold it. */
  onLoggedIn: (key: string | null) => void;
  onLoggedOut: (areScenesBack: boolean) => void;
  /** Whose page this tab is, for what it says about its work. */
  user: () => SessionUser;
};

let channel: BroadcastChannel | null = null;
let stopStorage: (() => void) | null = null;
let unsavedCheck: (() => boolean) | null = null;
/** The own questions that wait for answers, by their ID. */
const questions = new Map<string, (owner: SessionUser) => void>();

/**
 * Starts listening, once. A login counts from the channel and from the storage, whichever comes
 * first: the second finds the key already taken. Without BroadcastChannel (very old browsers) a tab
 * hears only new logins.
 */
export function listenToTabs(listeners: TabListeners): void {
  stopStorage ??= onNewStoredKey(() => listeners.onLoggedIn(null));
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
      listeners.onLoggedOut(message.areScenesBack);
      break;
    case TAB_MESSAGE.askUnsaved:
      if (hasUnsavedWorkHere()) {
        send({ type: TAB_MESSAGE.hasUnsaved, id: message.id, user: listeners.user() });
      }
      break;
    default:
      questions.get(message.id)?.(message.user);
  }
}

export function stopListeningToTabs(): void {
  channel?.close();
  channel = null;
  stopStorage?.();
  stopStorage = null;
}

export function tellLoggedIn(key: string | null): void {
  send({ type: TAB_MESSAGE.loggedIn, key });
}

export function tellLoggedOut(areScenesBack: boolean): void {
  send({ type: TAB_MESSAGE.loggedOut, areScenesBack });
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
 * Asks the other tabs for unsaved work: whose it is, one per tab that has some. Every tab gets
 * {@link TAB_ANSWER_MS} to answer, so nobody's work is left out.
 *
 * @param onOwner - Hears each answer at once, for a page that may close before all have spoken.
 */
export function askTabsForUnsavedWork(onOwner?: () => void): Promise<SessionUser[]> {
  if (!channel) return Promise.resolve([]);

  return new Promise((resolve) => {
    const owners: SessionUser[] = [];
    // Only tells questions apart (crypto.randomUUID needs https)
    const id = Math.random().toString(36).slice(2);
    questions.set(id, (owner) => {
      owners.push(owner);
      onOwner?.();
    });
    send({ type: TAB_MESSAGE.askUnsaved, id });
    setTimeout(() => {
      questions.delete(id);
      resolve(owners);
    }, TAB_ANSWER_MS);
  });
}

function send(message: TabMessage): void {
  channel?.postMessage(message);
}
