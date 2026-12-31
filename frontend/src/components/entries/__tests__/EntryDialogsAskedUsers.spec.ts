// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import EntityDialogs from "@/components/entities/EntityDialogs.vue";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import { SAY_AFTER_MS } from "@/composables/dependencies/useAskedUsers";
import de from "@/locales/de";
import { fetchDependencies, type Dependencies } from "@/services/dependenciesService";
import { useDependenciesStore } from "@/stores/dependenciesStore";

import EntryDialogs from "../EntryDialogs.vue";

vi.mock("@/services/dependenciesService", () => ({
  fetchDependencies: vi.fn<() => Promise<Dependencies>>(),
}));

const HELPER = "input_number.limit";
const helper = { entityId: HELPER, name: "Limit", kind: "helper" };
const used = {
  entityId: HELPER,
  uses: [],
  usedBy: [{ entityId: "binary_sensor.bright", name: "Bright", roles: ["value"] }],
} as unknown as Dependencies;
const unused = { entityId: HELPER, uses: [], usedBy: [] } as Dependencies;

const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];
let page: VueWrapper | null = null;

/** Each dialog asked about the helper, with what a yes would call. */
const DIALOGS = {
  "Löschen?": () => entryDialog("deletingEntry", "confirmDelete"),
  "Deaktivieren?": () => entryDialog("disablingEntry", "confirmDisable"),
  "Deaktivieren? of an entity": () => {
    const confirmed = vi.fn<() => void>();
    const names = ["deviceAreaOf", "bulkAreaIds", "switchAsOf", "bulkMoreIds"];
    const entityActions = {
      ...Object.fromEntries(names.map((name) => [name, ref(null)])),
      isBusy: ref(false),
      disabling: ref(helper),
      cancelDisable: vi.fn<() => void>(),
      confirmDisable: confirmed,
    } as unknown as ReturnType<typeof useEntityActions>;
    page = mount(EntityDialogs, { props: { entityActions }, global: { plugins: plugins() } });
    return { page, confirmed };
  },
};

function entryDialog(asked: string, confirm: string) {
  const confirmed = vi.fn<() => void>();
  const names = ["deletingEntry", "checkingBatteries", "disablingEntry", "duplicating"];
  const entryActions = {
    ...Object.fromEntries([...names, "renamingId"].map((name) => [name, ref(null)])),
    isBusy: ref(false),
    [asked]: ref(helper),
    [confirm]: confirmed,
  } as unknown as ReturnType<typeof useEntryActions>;
  page = mount(EntryDialogs, { props: { entryActions }, global: { plugins: plugins() } });
  return { page, confirmed };
}

const button = () => page!.get<HTMLButtonElement>(".confirm-dialog__danger");

describe("a dialog that names who uses it waits for the answer (0.18)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
    vi.mocked(fetchDependencies).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    page?.unmount();
    page = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(Object.entries(DIALOGS))(
    "%s is locked until the users are known",
    async (_name, open) => {
      let answer!: (found: Dependencies) => void;
      vi.mocked(fetchDependencies).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { page: dialog } = open();

      expect(button().element.disabled).toBe(true);
      // A usual answer comes sooner than a line about it
      expect(dialog.text()).not.toContain(de.deps.askedSearching);
      await vi.advanceTimersByTimeAsync(SAY_AFTER_MS);
      expect(dialog.text()).toContain(de.deps.askedSearching);

      answer(used);
      await flushPromises();
      expect(button().element.disabled).toBe(false);
      expect(dialog.text()).toContain("Bright");
      expect(dialog.text()).not.toContain(de.deps.askedSearching);
    },
  );

  it("can still be left with Escape while it waits", () => {
    vi.mocked(fetchDependencies).mockReturnValue(new Promise(() => undefined));
    const { page: dialog } = DIALOGS["Löschen?"]();
    expect(dialog.getComponent({ name: "DialogFrame" }).props("isBusy")).toBe(false);
  });

  it("asks nothing again while the open entry's users are there", () => {
    useDependenciesStore().current = used;
    DIALOGS["Löschen?"]();
    expect(fetchDependencies).not.toHaveBeenCalled();
    expect(button().element.disabled).toBe(false);
    expect(button().text()).toBe(de.deps.deleteAnyway);
  });

  it("does not wait for ever when the store drops what it had", async () => {
    const store = useDependenciesStore();
    store.current = used;
    DIALOGS["Löschen?"]();
    store.current = null;
    await flushPromises();
    expect(button().element.disabled).toBe(false);
    expect(button().text()).toBe(de.deps.deleteAnyway);
  });

  it("says that it could not be checked, and lets you go on", async () => {
    vi.mocked(fetchDependencies).mockRejectedValue(new Error("no answer"));
    const { page: dialog } = DIALOGS["Löschen?"]();
    await flushPromises();
    expect(dialog.text()).toContain(de.deps.askedFailed);
    expect(button().element.disabled).toBe(false);
  });

  it("says nothing when nobody uses it", async () => {
    vi.mocked(fetchDependencies).mockResolvedValue(unused);
    const { page: dialog } = DIALOGS["Löschen?"]();
    await flushPromises();
    expect(button().element.disabled).toBe(false);
    expect(dialog.find("[data-asked-users]").exists()).toBe(false);
    expect(dialog.text()).not.toContain(de.deps.askedFailed);
  });
});
