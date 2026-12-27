// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askTabsForUnsavedWork,
  askTabsToPutBack,
  hasUnsavedWorkHere,
  listenToTabs,
  provideUnsavedCheck,
  stopListeningToTabs,
  TAB_ANSWER_MS,
} from "@/services/authTabs";
import { provideSceneTrial, PUT_BACK_MS } from "@/services/sceneTrial";
import { forgetSessionKey, setSessionKey } from "@/services/sessionKey";
import { readTabMessage } from "@/services/tabMessages";

const KEY = "k".repeat(43);
const CHANNEL = "homeace.auth";
const TIM = { userId: "u1", userName: "Tim" };
const ANNA = { userId: "u2", userName: "Anna" };

vi.mock("@/utils/auth/ownFolder", () => ({ ownName: (name: string) => name }));

/** Another tab that answers questions the way `answer` says; hears everything. */
function openOtherTab(answer: (message: { id: string; type: string }) => unknown = () => null) {
  const channel = new BroadcastChannel(CHANNEL);
  const heard: unknown[] = [];
  channel.onmessage = (event: MessageEvent<{ id: string; type: string }>) => {
    heard.push(event.data);
    const reply = answer(event.data);
    if (reply) channel.postMessage(reply);
  };
  return { channel, heard };
}

const open: BroadcastChannel[] = [];

/** For faked timers: lets no faked time pass while it waits. */
const until = (check: () => void) => vi.waitFor(check, { interval: 0 });

function listen(onLoggedOut: () => void = () => undefined): void {
  listenToTabs({ onLoggedIn: () => undefined, onLoggedOut, user: () => TIM });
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

  it("takes whose work it is as a fresh user, with a name of limited length", () => {
    const user = { userId: "u2", userName: "A".repeat(500), isAdmin: true };

    expect(readTabMessage({ type: "hasUnsaved", id: "q", user })).toEqual({
      type: "hasUnsaved",
      id: "q",
      user: { userId: "u2", userName: "A".repeat(200) },
    });
    expect(readTabMessage({ type: "hasUnsaved", id: "q", user: "Anna" })).toBeNull();
    expect(readTabMessage({ type: "hasUnsaved", id: "q", user: { userName: "Anna" } })).toBeNull();
  });

  it("takes no key of another form, and nothing unknown", () => {
    expect(readTabMessage({ type: "loggedIn", key: "short" })).toEqual({
      type: "loggedIn",
      key: null,
    });
    expect(readTabMessage({ type: "hasUnsaved", user: ANNA })).toBeNull();
    expect(readTabMessage({ type: "putBack" })).toBeNull();
    expect(readTabMessage({ type: "hasUnsaved", id: "x".repeat(65), user: ANNA })).toBeNull();
    expect(readTabMessage({ type: "else", id: "q" })).toBeNull();
    expect(readTabMessage("loggedIn")).toBeNull();
    expect(readTabMessage(null)).toBeNull();
  });
});

describe("askTabsForUnsavedWork", () => {
  afterEach(() => vi.useRealTimers());

  it("collects whose work it is from every tab that has some", async () => {
    // The half second passes only once both have answered, however busy the computer is
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    listen();
    for (const user of [ANNA, TIM]) {
      const other = openOtherTab(({ id, type }) =>
        // The other tab's answer arrives here too
        type === "askUnsaved" ? { type: "hasUnsaved", id, user } : null,
      );
      open.push(other.channel);
    }

    const onOwner = vi.fn<() => void>();
    const answers = askTabsForUnsavedWork(onOwner);
    await until(() => expect(onOwner).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(TAB_ANSWER_MS);

    const owners = await answers;
    expect(owners).toHaveLength(2);
    expect(owners).toEqual(expect.arrayContaining([ANNA, TIM]));
  });

  it("is empty when nobody answers, and counts no answer to another question", async () => {
    listen();
    open.push(openOtherTab(() => ({ type: "hasUnsaved", id: "older", user: ANNA })).channel);

    await expect(askTabsForUnsavedWork()).resolves.toEqual([]);
  });

  it("answers the other tabs only while this one has unsaved work", async () => {
    const onLoggedOut = vi.fn<() => void>();
    listen(onLoggedOut);
    let isUnsaved = false;
    const takeBack = provideUnsavedCheck(() => isUnsaved);
    const other = openOtherTab();
    open.push(other.channel);

    other.channel.postMessage({ type: "askUnsaved", id: "first" });
    // Sent right behind the question: once it is here, the question was too
    other.channel.postMessage({ type: "loggedOut" });
    await vi.waitFor(() => expect(onLoggedOut).toHaveBeenCalled());

    isUnsaved = true;
    other.channel.postMessage({ type: "askUnsaved", id: "second" });
    await vi.waitFor(() =>
      expect(other.heard).toEqual([{ type: "hasUnsaved", id: "second", user: TIM }]),
    );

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
    listen(onLoggedOut);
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
    const takeBack = provideSceneTrial({
      isRunning: () => isRunning,
      sceneId: () => "scene.abend",
      putBack,
    });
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
      { type: "hasUnsaved", id: "asked", user: TIM },
      { type: "puttingBack", id: "second" },
      { type: "putBackDone", id: "second" },
    ]);
    expect(putBack).toHaveBeenCalledExactlyOnceWith(KEY);
  });
});
