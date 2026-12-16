// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import ImportSourceNote from "@/components/blueprints/import/ImportSourceNote.vue";
import de from "@/locales/de";

import { rawSourceUrlIn, sourceNoteOf } from "../sourceNote";

describe("sourceNoteOf", () => {
  it("says nothing while the link is kept as it was given", () => {
    expect(sourceNoteOf("https://example.com/a.yaml")).toBeNull();
    expect(sourceNoteOf(null)).toBeNull();
    expect(sourceNoteOf("  ")).toBeNull();
  });

  it.each([
    "https://me:secret@example.com/a.yaml",
    "https://example.com/a.yaml?token=abc",
    "https://example.com/a.yaml#line5",
  ])("names the stored link when something fell off: %s", (raw) => {
    expect(sourceNoteOf(raw)).toEqual({ kind: "stored", url: "https://example.com/a.yaml" });
  });

  it("says that none is kept for a link too long or not http(s)", () => {
    expect(sourceNoteOf(`https://example.com/${"a".repeat(2000)}`)).toEqual({ kind: "none" });
    expect(sourceNoteOf("javascript:alert(1)")).toEqual({ kind: "none" });
    expect(sourceNoteOf("ftp://example.com/a.yaml")).toEqual({ kind: "none" });
  });
});

describe("rawSourceUrlIn", () => {
  it("reads the source_url of the blueprint block as typed", () => {
    const text =
      "blueprint:\n  name: X\n  source_url: 'https://e.com/a.yaml?token=1'\n  domain: automation";
    expect(rawSourceUrlIn(text)).toBe("https://e.com/a.yaml?token=1");
    expect(rawSourceUrlIn("blueprint:\n  name: X")).toBeNull();
  });
});

describe("ImportSourceNote", () => {
  const show = (raw: string | null) =>
    mount(ImportSourceNote, {
      props: { raw },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

  it("shows the stored link as plain text and never the dropped part", () => {
    const wrapper = show("https://example.com/a.yaml?token=geheim");
    expect(wrapper.text()).toBe(
      "Als Quelle gespeichert: https://example.com/a.yaml (ohne Benutzer, Query und Fragment)",
    );
    expect(wrapper.html()).not.toContain("geheim");
  });

  it("shows no line for a plain link and the other line when none is kept", () => {
    expect(show("https://example.com/a.yaml").find("[data-import-source]").exists()).toBe(false);
    expect(show("file:///x").text()).toBe("Kein Quell-Link gespeichert");
  });
});
