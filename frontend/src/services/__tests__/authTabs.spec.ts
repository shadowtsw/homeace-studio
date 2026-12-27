import { describe, expect, it } from "vitest";

import { readTabMessage } from "@/services/authTabs";

const KEY = "k".repeat(43);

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
  });

  it("takes no key of another form, and nothing unknown", () => {
    expect(readTabMessage({ type: "loggedIn", key: "short" })).toEqual({
      type: "loggedIn",
      key: null,
    });
    expect(readTabMessage({ type: "else" })).toBeNull();
    expect(readTabMessage("loggedIn")).toBeNull();
    expect(readTabMessage(null)).toBeNull();
  });
});
