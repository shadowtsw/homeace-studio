// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchRunning } from "@/services/blueprintsService";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  fetchNameInFile: vi.fn<() => Promise<NameInFileState>>(),
}));

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchRunning: vi.fn<() => Promise<string[]>>(),
}));

const script = {
  entityId: "script.flur_aus",
  name: "Flur aus",
  kind: "script",
  isInRegistry: true,
} as Entry;

function setUp() {
  let actions!: ReturnType<typeof useEntryActions>;
  mount(
    defineComponent({
      setup() {
        actions = useEntryActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return actions;
}

async function renameAndRead(state: NameInFileState | null, entry: Entry = script) {
  if (state) vi.mocked(fetchNameInFile).mockResolvedValue(state);
  else vi.mocked(fetchNameInFile).mockRejectedValue(new Error("gone"));
  vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue();
  await setUp().rename({ entry, name: "Eingang aus" });
  return useToastStore().toasts.map((toast) => toast.text);
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchNameInFile).mockReset();
  vi.mocked(fetchRunning).mockReset().mockResolvedValue([]);
});

describe("renaming in the title or the list: what the file keeps (0.17.3, question 5)", () => {
  it("says the YAML file keeps its name where HomeAce may not write it", async () => {
    const texts = await renameAndRead({ status: "kept", alias: "Flur aus", reason: "outside" });

    expect(texts).toEqual(["Umbenannt. In der YAML-Datei bleibt „Flur aus“."]);
  });

  it("the same for a flow HomeAce could only save rounded", async () => {
    const texts = await renameAndRead({ status: "kept", alias: "Flur", reason: "number" });

    expect(texts).toEqual(["Umbenannt. In der YAML-Datei bleibt „Flur“."]);
  });

  it("names the new name as before when the file takes it", async () => {
    const texts = await renameAndRead({ status: "same", alias: "Flur aus", reason: null });

    expect(texts).toEqual(["Umbenannt in „Eingang aus“"]);
  });

  it("stays the old toast when the file cannot be read", async () => {
    const texts = await renameAndRead(null);

    expect(texts).toEqual(["Umbenannt in „Eingang aus“"]);
  });

  it("does not ask about helpers, whose name HA keeps in its own store", async () => {
    const helper = { ...script, entityId: "input_boolean.flur", kind: "helper" } as Entry;

    await renameAndRead({ status: "kept", alias: "Flur", reason: "yaml" }, helper);

    expect(fetchNameInFile).not.toHaveBeenCalled();
  });
});

describe("renaming in the title or the list while the flow runs (0.17.3, question 6)", () => {
  beforeEach(() => vi.mocked(fetchRunning).mockResolvedValue([script.entityId]));

  it("says the run in progress was ended when the file takes the new name", async () => {
    const texts = await renameAndRead({ status: "same", alias: "Flur aus", reason: null });

    expect(fetchRunning).toHaveBeenCalledWith([script.entityId]);
    expect(texts).toEqual(["Umbenannt. Der laufende Durchlauf wurde abgebrochen."]);
  });

  it("not when the file already says the new name: nothing is written, nothing reloads", async () => {
    const texts = await renameAndRead({ status: "differs", alias: "Eingang aus", reason: null });

    expect(texts).toEqual(["Umbenannt in „Eingang aus“"]);
  });

  it("not where the file keeps its name: HA reloads nothing", async () => {
    const texts = await renameAndRead({ status: "kept", alias: "Flur aus", reason: "outside" });

    expect(texts).toEqual(["Umbenannt. In der YAML-Datei bleibt „Flur aus“."]);
  });
});

describe("renaming in the title or the list while HA hangs (0.17.3, Session 151 note F)", () => {
  it("is busy at once, gives the two questions up after 2 s and renames with the old toast", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetchNameInFile).mockReturnValue(new Promise(() => undefined));
      vi.mocked(fetchRunning).mockReturnValue(new Promise(() => undefined));
      const update = vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue();
      const actions = setUp();

      const renamed = actions.rename({ entry: script, name: "Eingang aus" });
      expect(actions.isBusy.value).toBe(true);

      await vi.advanceTimersByTimeAsync(1900);
      expect(update).not.toHaveBeenCalled();
      expect(actions.isBusy.value).toBe(true);

      await vi.advanceTimersByTimeAsync(100);
      await renamed;
      expect(update).toHaveBeenCalledWith({
        entityId: script.entityId,
        changes: { name: "Eingang aus" },
      });
      expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
        "Umbenannt in „Eingang aus“",
      ]);
      expect(actions.isBusy.value).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
