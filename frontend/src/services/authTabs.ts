import { ownName } from "@/utils/auth/ownFolder";

import { isSceneTrialRunning, PUT_BACK_MS, putSceneTrialBack } from "./sceneTrial";
import type { SessionUser } from "./session";
import { newestKey, onNewStoredKey } from "./sessionKey";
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
  onLoggedOut: () => void;
  /** Whose page this tab is, for what it says about its work. */
  user: () => SessionUser;
};

let channel: BroadcastChannel | null = null;
let stopStorage: (() => void) | null = null;
let unsavedCheck: (() => boolean) | null = null;
/** The own questions that wait for answers, by their ID. */
const questions = new Map<string, (answer: TabMessage) => void>();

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
      listeners.onLoggedOut();
      break;
    case TAB_MESSAGE.askUnsaved:
      if (hasUnsavedWorkHere()) {
        send({ type: TAB_MESSAGE.hasUnsaved, id: message.id, user: listeners.user() });
      }
      break;
    case TAB_MESSAGE.putBack:
      void putBackFor(message.id);
      break;
    default:
      questions.get(message.id)?.(message);
  }
}

/** Another tab logs out: the devices of a scene trial here go back first. */
async function putBackFor(id: string): Promise<void> {
  if (!isSceneTrialRunning()) return;

  send({ type: TAB_MESSAGE.puttingBack, id });
  await putSceneTrialBack(newestKey());
  send({ type: TAB_MESSAGE.putBackDone, id });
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
 * Asks the other tabs for unsaved work: whose it is, one per tab that has some. Every tab gets
 * {@link TAB_ANSWER_MS} to answer, so nobody's work is left out.
 *
 * @param onOwner - Hears each answer at once, for a page that may close before all have spoken.
 */
export function askTabsForUnsavedWork(onOwner?: () => void): Promise<SessionUser[]> {
  if (!channel) return Promise.resolve([]);

  return new Promise((resolve) => {
    const owners: SessionUser[] = [];
    const id = ask({
      type: TAB_MESSAGE.askUnsaved,
      onAnswer: (answer) => {
        if (answer.type !== TAB_MESSAGE.hasUnsaved) return;
        owners.push(answer.user);
        onOwner?.();
      },
    });
    setTimeout(() => {
      questions.delete(id);
      resolve(owners);
    }, TAB_ANSWER_MS);
  });
}

/**
 * Has the other tabs put back what a scene trial switched there, and waits for those that say they
 * do; for a tab or an HA that does not answer no longer than {@link PUT_BACK_MS}.
 */
export function askTabsToPutBack(): Promise<void> {
  if (!channel) return Promise.resolve();

  return new Promise((resolve) => {
    let running = 0;
    let hasEveryoneSpoken = false;
    const finish = (): void => {
      clearTimeout(answerTimer);
      clearTimeout(endTimer);
      questions.delete(id);
      resolve();
    };
    const answerTimer = setTimeout(() => {
      hasEveryoneSpoken = true;
      if (running === 0) finish();
    }, TAB_ANSWER_MS);
    const endTimer = setTimeout(finish, PUT_BACK_MS);
    const id = ask({
      type: TAB_MESSAGE.putBack,
      onAnswer: (answer) => {
        running += answer.type === TAB_MESSAGE.puttingBack ? 1 : -1;
        if (hasEveryoneSpoken && running === 0) finish();
      },
    });
  });
}

/** @returns The question's ID; it only tells questions apart (crypto.randomUUID needs https). */
function ask({
  type,
  onAnswer,
}: {
  type: typeof TAB_MESSAGE.askUnsaved | typeof TAB_MESSAGE.putBack;
  onAnswer: (answer: TabMessage) => void;
}): string {
  const id = Math.random().toString(36).slice(2);
  questions.set(id, onAnswer);
  send({ type, id });

  return id;
}

function send(message: TabMessage): void {
  channel?.postMessage(message);
}
