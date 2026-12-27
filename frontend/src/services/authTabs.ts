import { ownName } from "@/utils/auth/ownFolder";

import { isSessionKey } from "./sessionKey";

/**
 * What the tabs of one browser tell each other about the login in HomeAce's own container
 * (docs/features/docker-login.md): they share the cookie and the key, so a login or a logout in one
 * concerns all.
 */
const AUTH_CHANNEL = "homeace.auth";

const TAB_MESSAGE = { loggedIn: "loggedIn", loggedOut: "loggedOut" } as const;

type TabMessage =
  /** `key` only when the browser's storage took none; else it is read there. */
  | { type: typeof TAB_MESSAGE.loggedIn; key: string | null }
  | { type: typeof TAB_MESSAGE.loggedOut };

export type TabListeners = {
  /** Another tab or the login window logged in; its key when the storage does not hold it. */
  onLoggedIn: (key: string | null) => void;
  onLoggedOut: () => void;
};

let channel: BroadcastChannel | null = null;

/** Starts listening, once; without BroadcastChannel (very old browsers) every tab is on its own. */
export function listenToTabs({ onLoggedIn, onLoggedOut }: TabListeners): void {
  if (channel || typeof BroadcastChannel === "undefined") return;

  channel = new BroadcastChannel(ownName(AUTH_CHANNEL));
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = readTabMessage(event.data);
    if (message?.type === TAB_MESSAGE.loggedIn) onLoggedIn(message.key);
    else if (message?.type === TAB_MESSAGE.loggedOut) onLoggedOut();
  };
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

function send(message: TabMessage): void {
  channel?.postMessage(message);
}

/** Builds a fresh message with only the known fields; anything else is none. */
export function readTabMessage(value: unknown): TabMessage | null {
  if (typeof value !== "object" || value === null) return null;

  const { type, key } = value as Record<string, unknown>;
  if (type === TAB_MESSAGE.loggedOut) return { type };
  if (type === TAB_MESSAGE.loggedIn) return { type, key: isSessionKey(key) ? key : null };

  return null;
}
