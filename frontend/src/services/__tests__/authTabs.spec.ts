import { afterEach, describe, expect, it, vi } from "vitest";

import {
  askTabsForUnsavedWork,
  hasUnsavedWorkHere,
  listenToTabs,
  provideUnsavedCheck,
  stopListeningToTabs,
} from "@/services/authTabs";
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
  });

  it("takes no key of another form, and nothing unknown", () => {
    expect(readTabMessage({ type: "loggedIn", key: "short" })).toEqual({
      type: "loggedIn",
      key: null,
    });
    expect(readTabMessage({ type: "hasUnsaved" })).toBeNull();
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
