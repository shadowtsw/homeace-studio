// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EditorCatalog } from "@/types/editor";

import NewerHaNote from "../import/NewerHaNote.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
  };
});

/** HA as the editor's catalog names it; undefined: HA did not say. */
function runningHa(haVersion: string | undefined): void {
  useSettingsStore().locale = "de";
  useEditorStore().catalogs = {
    de: {
      triggers: {},
      conditions: {},
      actions: {},
      ...(haVersion ? { haVersion } : {}),
    } as unknown as EditorCatalog,
  };
}

function note(minVersion: string, where: "import" | "fill" = "import") {
  return mount(NewerHaNote, {
    props: { minVersion, where },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("NewerHaNote (0.17.0, Fund 27)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says the blueprint needs a newer Home Assistant, with both versions as plain text", () => {
    runningHa("2025.8.0");
    const text = note("2026.4.0").get("[data-newer-ha]").text();
    expect(text).toContain("Braucht eine neuere Home Assistant.");
    expect(text).toContain(
      "Die Blueprint nennt Home Assistant 2026.4.0 als Mindestversion, deine ist 2025.8.0. Du kannst sie speichern",
    );
  });

  it("while filling in, says that creating waits for the update", () => {
    runningHa("2025.8.0");
    expect(note("2026.4.0", "fill").text()).toContain(
      "„In HA anlegen“ klappt erst nach einem Update.",
    );
  });

  it("says nothing on a new enough HA, without a version or with one it cannot read", () => {
    runningHa("2026.12.2");
    expect(note("2026.4.0").find("[data-newer-ha]").exists()).toBe(false);
    expect(note("").find("[data-newer-ha]").exists()).toBe(false);
    expect(note("soon").find("[data-newer-ha]").exists()).toBe(false);

    runningHa(undefined);
    expect(note("2099.1.0").find("[data-newer-ha]").exists()).toBe(false);
  });
});
