// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askTabsForUnsavedWork,
  hasUnsavedWorkHere,
  listenToTabs,
  provideUnsavedCheck,
  stopListeningToTabs,
  TAB_ANSWER_MS,
} from "@/services/authTabs";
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
    expect(readTabMessage({ type: "loggedOut", key: KEY })).toEqual({
      type: "loggedOut",
      areScenesBack: true,
    });
    // Only a plain "false" makes the tabs name the devices
    for (const [said, areScenesBack] of [
      [false, false],
      [0, true],
      ["false", true],
    ]) {
      expect(readTabMessage({ type: "loggedOut", areScenesBack: said })).toEqual({
        type: "loggedOut",
        areScenesBack,
      });
    }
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
    expect(readTabMessage({ type: "askUnsaved" })).toBeNull();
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
