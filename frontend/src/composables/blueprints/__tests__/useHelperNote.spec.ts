// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import { useHelperNote } from "../useHelperNote";

const text = { key: "message", field: "text" } as Ingredient;

function noteOf(value: unknown): string | null {
  let note!: ReturnType<typeof useHelperNote>;
  const Host = defineComponent({
    setup() {
      note = useHelperNote();
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return note({ ingredient: text, value })?.text ?? null;
}

describe("useHelperNote", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useLookupsStore().entities = [
      { entityId: "input_text.note", state: "Hallo", unit: null },
      { entityId: "input_text.pin", state: "", isStateHidden: true, unit: null },
    ] as EntityOption[];
  });

  it("says what the helper holds right now, or that a password helper keeps it hidden", () => {
    expect(noteOf("{{ states('input_text.note') }}")).toBe("aus dem Helfer, gerade Hallo");
    expect(noteOf("{{ states('input_text.pin') }}")).toBe("aus dem Helfer, gerade verdeckt");
  });

  it("says nothing about a fixed value", () => {
    expect(noteOf("Hallo")).toBeNull();
  });
});
