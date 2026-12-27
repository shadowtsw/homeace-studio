import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askTabsForUnsavedWork,
  askTabsToPutBack,
  hasUnsavedWorkHere,
  listenToTabs,
  provideUnsavedCheck,
  stopListeningToTabs,
} from "@/services/authTabs";
import { provideSceneTrial, PUT_BACK_MS } from "@/services/sceneTrial";
import { forgetSessionKey, setSessionKey } from "@/services/sessionKey";
import { readTabMessage } from "@/services/tabMessages";

const KEY = "k".repeat(43);
const CHANNEL = "homeace.auth";

vi.mock("@/utils/auth/ownFolder", () => ({ ownName: (name: string) => name }));

/** Another tab that answers questions the way `answer` says; hears everything. */
function openOtherTab(answer: (message: { id: string }) => unknown = () => null) {
  const channel = new BroadcastChannel(CHANNEL);
  const heard: unknown[] = [];
  channel.onmessage = (event: MessageEvent<{ id: string }>) => {
    heard.push(event.data);
    const reply = answer(event.data);
    if (reply) channel.postMessage(reply);
  };
  return { channel, heard };
}

const open: BroadcastChannel[] = [];

function listen(): void {
  listenToTabs({ onLoggedIn: () => undefined, onLoggedOut: () => undefined });
}

afterEach(() => {
  stopListeningToTabs();
  for (const channel of open.splice(0)) channel.close();
});

describe("readTabMessage", () => {
  it("builds a fresh message with only the known fields", () => {
    expect(readTabMessage({ type: "loggedOut", key: KEY })).toEqual({ type: "loggedOut" });
    expect(readTabMessage({ type: "loggedIn", key: null })).toEqual({
      type: "loggedIn",
      key: null,
    });
    expect(readTabMessage({ type: "loggedIn", key: KEY, x: 1 })).toEqual({
      type: "loggedIn",
      key: KEY,
    });
    expect(readTabMessage({ type: "askUnsaved", id: "q", x: 1 })).toEqual({
      type: "askUnsaved",
      id: "q",
    });
    for (const type of ["putBack", "puttingBack", "putBackDone"]) {
      expect(readTabMessage({ type, id: "q", scene: "scene.x" })).toEqual({ type, id: "q" });
    }
  });

  it("takes no key of another form, and nothing unknown", () => {
    expect(readTabMessage({ type: "loggedIn", key: "short" })).toEqual({
      type: "loggedIn",
      key: null,
    });
    expect(readTabMessage({ type: "hasUnsaved" })).toBeNull();
    expect(readTabMessage({ type: "putBack" })).toBeNull();
    expect(readTabMessage({ type: "hasUnsaved", id: "x".repeat(65) })).toBeNull();
    expect(readTabMessage({ type: "else" })).toBeNull();
    expect(readTabMessage("loggedIn")).toBeNull();
    expect(readTabMessage(null)).toBeNull();
  });
});

describe("askTabsForUnsavedWork", () => {
  it("is true as soon as one tab says so", async () => {
    listen();
    open.push(openOtherTab(({ id }) => ({ type: "hasUnsaved", id })).channel);

    await expect(askTabsForUnsavedWork()).resolves.toBe(true);
  });

  it("is false when nobody answers, and counts no answer to another question", async () => {
    listen();
    open.push(openOtherTab(() => ({ type: "hasUnsaved", id: "older" })).channel);

    await expect(askTabsForUnsavedWork()).resolves.toBe(false);
  });

  it("answers the other tabs only while this one has unsaved work", async () => {
    listen();
    let isUnsaved = false;
    const takeBack = provideUnsavedCheck(() => isUnsaved);
    const other = openOtherTab();
    open.push(other.channel);

    other.channel.postMessage({ type: "askUnsaved", id: "first" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(other.heard).toEqual([]);

    isUnsaved = true;
    other.channel.postMessage({ type: "askUnsaved", id: "second" });
    await vi.waitFor(() => expect(other.heard).toEqual([{ type: "hasUnsaved", id: "second" }]));

    takeBack();
    expect(hasUnsavedWorkHere()).toBe(false);
  });
});

describe("askTabsToPutBack", () => {
  /**
   * Asks a tab that says it puts back; resolves once that arrived here ("loggedOut" right behind it
   * tells). Only the own waiting is faked, the channel itself runs.
   */
  async function askTabWithTrial() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const onLoggedOut = vi.fn<() => void>();
    listenToTabs({ onLoggedIn: () => undefined, onLoggedOut });
    const other = openOtherTab(({ id }) => ({ type: "puttingBack", id }));
    open.push(other.channel);
    const done = vi.fn<() => void>();

    void askTabsToPutBack().then(done);
    await until(() => expect(other.heard).toHaveLength(1));
    other.channel.postMessage({ type: "loggedOut" });
    await until(() => expect(onLoggedOut).toHaveBeenCalled());

    const { id } = other.heard[0] as { id: string };
    return { done, sayDone: () => other.channel.postMessage({ type: "putBackDone", id }) };
  }

  /** Lets no faked time pass while it waits. */
  const until = (check: () => void) => vi.waitFor(check, { interval: 0 });

  afterEach(() => vi.useRealTimers());

  it("waits until the tab that puts back is done", async () => {
    const { done, sayDone } = await askTabWithTrial();
    await vi.advanceTimersByTimeAsync(PUT_BACK_MS - 1);
    expect(done).not.toHaveBeenCalled();

    sayDone();

    await until(() => expect(done).toHaveBeenCalled());
  });

  it("goes on after the limit when that tab never gets done", async () => {
    const { done } = await askTabWithTrial();

    await vi.advanceTimersByTimeAsync(PUT_BACK_MS);

    expect(done).toHaveBeenCalled();
  });

  it("goes on after a moment when no tab has a trial", async () => {
    listen();
    await expect(askTabsToPutBack()).resolves.toBeUndefined();
  });

  it("puts the trial here back with this browser's login when another tab asks", async () => {
    listen();
    setSessionKey(KEY);
    const putBack = vi.fn<(key: string | null) => Promise<void>>(() => Promise.resolve());
    let isRunning = false;
    const takeBack = provideSceneTrial({ isRunning: () => isRunning, putBack });
    const noMoreWork = provideUnsavedCheck(() => true);
    const other = openOtherTab();
    open.push(other.channel);

    // Without a trial this tab says nothing; the answer to the next question shows it was asked
    other.channel.postMessage({ type: "putBack", id: "first" });
    other.channel.postMessage({ type: "askUnsaved", id: "asked" });
    await vi.waitFor(() => expect(other.heard).toHaveLength(1));
    isRunning = true;
    other.channel.postMessage({ type: "putBack", id: "second" });
    await vi.waitFor(() => expect(other.heard).toHaveLength(3));
    takeBack();
    noMoreWork();
    forgetSessionKey();

    expect(other.heard).toEqual([
      { type: "hasUnsaved", id: "asked" },
      { type: "puttingBack", id: "second" },
      { type: "putBackDone", id: "second" },
    ]);
    expect(putBack).toHaveBeenCalledExactlyOnceWith(KEY);
  });
});
