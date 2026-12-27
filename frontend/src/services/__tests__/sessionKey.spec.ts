// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES } from "@/constants/preferences";
import { readStoredKey, removeStoredKey, storeKey } from "@/services/sessionKey";

const KEY = "k".repeat(43);
const STORAGE_KEY = PREFERENCES.sessionKey.storageKey;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("the kept key half", () => {
  it("is kept and removed again", () => {
    expect(storeKey(KEY)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(KEY);
    expect(readStoredKey()).toBe(KEY);

    removeStoredKey();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it.each(["", "short", `${KEY}\r\nx-evil: 1`, "k".repeat(129), `{"key":"${KEY}"}`])(
    "counts as none when it is not of the backend's form: %j",
    (value) => {
      localStorage.setItem(STORAGE_KEY, value);

      expect(readStoredKey()).toBeNull();
    },
  );

  it("each HomeAce below a folder of the same address keeps its own", () => {
    window.history.replaceState(null, "", "/one/");
    storeKey(KEY);

    window.history.replaceState(null, "", "/two/");
    expect(readStoredKey()).toBeNull();
    window.history.replaceState(null, "", "/one/?x=1#/");
    expect(readStoredKey()).toBe(KEY);
  });

  it("says so when the browser takes nothing, and leaves no older key behind", () => {
    storeKey(KEY);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(storeKey("n".repeat(43))).toBe(false);
    expect(readStoredKey()).toBeNull();
  });

  it("is none, without an error, when the storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });

    expect(readStoredKey()).toBeNull();
  });
});
