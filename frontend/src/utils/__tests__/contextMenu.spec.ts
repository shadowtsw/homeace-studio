// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  CONTEXT_KIND,
  contextKey,
  isMenuKey,
  keepsBrowserMenu,
  parseContextKey,
} from "@/utils/contextMenu";

describe("context keys", () => {
  it("round-trips kind and id, also ids with a colon", () => {
    const key = contextKey({ kind: CONTEXT_KIND.folder, id: "Haus: oben/Bad" });
    expect(parseContextKey(key)).toEqual({ kind: "folder", id: "Haus: oben/Bad" });
  });

  it("keeps an empty id ('Ohne Bereich')", () => {
    expect(parseContextKey("area:")).toEqual({ kind: "area", id: "" });
  });

  it("refuses unknown kinds and keys without a kind", () => {
    expect(parseContextKey("label:x")).toBeNull();
    expect(parseContextKey(":x")).toBeNull();
    expect(parseContextKey("entity")).toBeNull();
  });
});

describe("keepsBrowserMenu", () => {
  const host = (html: string): Element => {
    const root = document.createElement("div");
    root.innerHTML = html;
    return root.querySelector("[data-target]")!;
  };

  it("keeps the browser's menu in fields and inside the menu itself", () => {
    expect(keepsBrowserMenu({ target: host("<input data-target />"), selectedText: "" })).toBe(
      true,
    );
    expect(
      keepsBrowserMenu({
        target: host('<div contenteditable="true"><b data-target></b></div>'),
        selectedText: "",
      }),
    ).toBe(true);
    expect(
      keepsBrowserMenu({
        target: host('<div class="quick-menu"><button data-target></button></div>'),
        selectedText: "",
      }),
    ).toBe(true);
  });

  it("keeps it on selected text, but not for an empty selection", () => {
    const row = host('<div data-ctx="entity:a"><span data-target>Name</span></div>');
    expect(keepsBrowserMenu({ target: row, selectedText: "Name" })).toBe(true);
    expect(keepsBrowserMenu({ target: row, selectedText: "  " })).toBe(false);
  });
});

describe("isMenuKey", () => {
  it("knows the menu key and Shift+F10, not F10 alone", () => {
    expect(isMenuKey({ key: "ContextMenu", shiftKey: false })).toBe(true);
    expect(isMenuKey({ key: "F10", shiftKey: true })).toBe(true);
    expect(isMenuKey({ key: "F10", shiftKey: false })).toBe(false);
  });
});
