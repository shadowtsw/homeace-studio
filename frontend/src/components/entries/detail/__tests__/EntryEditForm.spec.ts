// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { AlignItem, AlignResult, NameInFileState } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

import EntryEditForm from "../EntryEditForm.vue";
import EntryPlaceForm from "../EntryPlaceForm.vue";
import PlaceFolderField from "../PlaceFolderField.vue";

const api = vi.hoisted(() => ({
  read: vi.fn<(entityId: string) => Promise<NameInFileState>>(),
  align: vi.fn<(items: AlignItem[]) => Promise<AlignResult[]>>(),
  running: vi.fn<(entityIds: string[]) => Promise<string[]>>(),
}));

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  fetchNameInFile: api.read,
  alignNames: api.align,
}));
vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchRunning: api.running,
}));
vi.mock("@/services/checkupService", async (original) => ({
  ...(await original<typeof import("@/services/checkupService")>()),
  fetchCheckup: () => Promise.resolve({ findings: [], ignoredCount: 0, checkedAt: "" }),
}));
vi.mock("@/services/versionsService", async (original) => ({
  ...(await original<typeof import("@/services/versionsService")>()),
  fetchTrash: () => Promise.resolve([]),
}));

const SCRIPT = "script.flur_aus";
const entry = {
  entityId: SCRIPT,
  name: "Eingang aus",
  kind: "script",
  domain: "script",
  icon: null,
  labels: [],
  area: null,
  isInRegistry: true,
} as unknown as Entry;

const state = (read: Partial<NameInFileState>): NameInFileState => ({
  status: "same",
  alias: "Flur aus",
  reason: null,
  ...read,
});

async function mountWith(read: NameInFileState) {
  api.read.mockResolvedValue(read);
  const wrapper = mount(EntryEditForm, {
    props: { entry, labels: [], fallbackIcon: "mdi:script-text", isBusy: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { IconField: true, LabelPicker: true },
    },
  });
  await flushPromises();
  return wrapper;
}

async function hint(read: NameInFileState): Promise<string> {
  const wrapper = await mountWith(read);
  return wrapper.find(".form-field__hint").exists() ? wrapper.find(".form-field__hint").text() : "";
}

beforeEach(() => {
  setActivePinia(createPinia());
  api.read.mockReset();
  api.align.mockReset();
  api.running.mockReset().mockResolvedValue([]);
});

describe("EntryEditForm: the name field says before saving when the file keeps its name (Fund 104)", () => {
  it("says nothing when HomeAce writes the name into scripts.yaml too", async () => {
    expect(await hint(state({ status: "same" }))).toBe("");
  });

  it("names the YAML file elsewhere and the name that stays there", async () => {
    const text = await hint(state({ status: "kept", reason: "outside" }));

    expect(text).toContain("Steht nicht in automations.yaml bzw. scripts.yaml");
    expect(text).toContain("„Flur aus“");
  });

  it("gives the large number as the reason when the flow is in scripts.yaml but read-only", async () => {
    const text = await hint(state({ status: "kept", reason: "number" }));

    expect(text).toContain("sehr große Zahl ohne Anführungszeichen");
    expect(text).not.toContain("Steht nicht in");
  });

  it("says the same for a scene or helper from YAML, without the reason of a flow (question 6)", async () => {
    const text = await hint(state({ status: "kept", reason: "yaml", alias: "Abend" }));

    expect(text).toBe(
      "Umbenennen ändert nur den Namen in Home Assistant, in der YAML-Datei bleibt „Abend“.",
    );
  });

  it("claims no name where Home Assistant loaded none from YAML", async () => {
    expect(await hint(state({ status: "kept", reason: "yaml", alias: null }))).toBe("");
  });

  it("asks the backend for this entry", async () => {
    await mountWith(state({}));

    expect(api.read).toHaveBeenCalledWith(SCRIPT);
  });
});

describe('EntryEditForm: "Angleichen" when the file still says an older name (0.17.3, question 4)', () => {
  it("offers it only while the file says another name", async () => {
    const same = await mountWith(state({ status: "same", alias: "Eingang aus" }));
    expect(same.find("[data-name-in-file]").exists()).toBe(false);

    const differs = await mountWith(state({ status: "differs" }));
    expect(differs.find("[data-name-in-file]").text()).toContain(
      "In der Datei steht noch „Flur aus“.",
    );
    expect(differs.find("[data-name-align]").text()).toBe("Angleichen");
  });

  it("offers nothing where HomeAce may not write the file", async () => {
    const wrapper = await mountWith(state({ status: "kept", reason: "outside" }));

    expect(wrapper.find("[data-name-in-file]").exists()).toBe(false);
  });

  it("writes the entry's name with the name the page showed, then reads again", async () => {
    const wrapper = await mountWith(state({ status: "differs" }));
    api.align.mockResolvedValue([{ entityId: SCRIPT, result: "written" }]);
    api.read.mockResolvedValue(state({ status: "same", alias: "Eingang aus" }));

    await wrapper.find("[data-name-align]").trigger("click");
    await flushPromises();

    expect(api.align).toHaveBeenCalledWith([
      { entityId: SCRIPT, name: "Eingang aus", alias: "Flur aus" },
    ]);
    expect(wrapper.find("[data-name-in-file]").exists()).toBe(false);
  });
});

describe('EntryEditForm: "Läuft gerade" before renaming or aligning (0.17.3, question 6)', () => {
  const runningLine = (wrapper: Awaited<ReturnType<typeof mountWith>>) =>
    wrapper.find("[data-name-running]").exists() ? wrapper.find("[data-name-running]").text() : "";

  it("says renaming ends the run once another name is typed", async () => {
    api.running.mockResolvedValue([SCRIPT]);
    const wrapper = await mountWith(state({ status: "same", alias: "Eingang aus" }));
    expect(runningLine(wrapper)).toBe("");

    await wrapper.find("[data-entry-name]").setValue("Bad an");
    await flushPromises();

    expect(runningLine(wrapper)).toBe("Läuft gerade: Umbenennen bricht den Durchlauf ab");
  });

  it("says aligning ends the run while the file says another name", async () => {
    api.running.mockResolvedValue([SCRIPT]);
    const wrapper = await mountWith(state({ status: "differs" }));
    await flushPromises();

    expect(runningLine(wrapper)).toBe("Läuft gerade: Angleichen bricht den Durchlauf ab");
    expect(wrapper.find("[data-name-align]").attributes("disabled")).toBeUndefined();
  });

  it("says nothing while the flow does not run", async () => {
    const wrapper = await mountWith(state({ status: "differs" }));
    await flushPromises();

    expect(api.running).toHaveBeenCalledWith([SCRIPT]);
    expect(runningLine(wrapper)).toBe("");
  });

  it("does not ask where saving the name leaves the file alone", async () => {
    api.running.mockResolvedValue([SCRIPT]);
    const wrapper = await mountWith(state({ status: "kept", reason: "outside" }));

    await wrapper.find("[data-entry-name]").setValue("Bad an");
    await flushPromises();

    expect(api.running).not.toHaveBeenCalled();
    expect(runningLine(wrapper)).toBe("");
  });
});

describe("EntryEditForm: the line belongs to the entry shown (0.17.3, Session 151 Fund 2)", () => {
  const BAD = { ...entry, entityId: "script.bad_an", name: "Bad an" } as Entry;

  it("never shows the line of the entry before while the next one is read", async () => {
    const wrapper = await mountWith(state({ status: "differs" }));
    expect(wrapper.find("[data-name-in-file]").text()).toContain("Flur aus");

    let answer: (read: NameInFileState) => void = () => undefined;
    api.read.mockReturnValue(new Promise<NameInFileState>((resolve) => (answer = resolve)));
    await wrapper.setProps({ entry: BAD });
    await flushPromises();

    // Not read yet: nothing of "Eingang aus" under "Bad an", but its place stays, nothing jumps
    expect(wrapper.find("[data-name-in-file]").exists()).toBe(false);
    expect(wrapper.find("[data-name-align]").exists()).toBe(false);
    expect(wrapper.find("[data-name-place]").exists()).toBe(true);

    answer(state({ status: "same", alias: "Bad an" }));
    await flushPromises();
    expect(wrapper.find("[data-name-in-file]").exists()).toBe(false);
    expect(wrapper.find("[data-name-place]").exists()).toBe(false);
  });

  it("drops the hint of a package entry the same way", async () => {
    const wrapper = await mountWith(state({ status: "kept", reason: "outside" }));
    expect(wrapper.find(".form-field__hint").exists()).toBe(true);

    api.read.mockReturnValue(new Promise<NameInFileState>(() => undefined));
    await wrapper.setProps({ entry: BAD });
    await flushPromises();

    expect(wrapper.find(".form-field__hint").exists()).toBe(false);
    expect(wrapper.find("[data-name-place]").exists()).toBe(false);
  });

  it("ignores an answer that arrives after the next entry was asked", async () => {
    const answers: ((read: NameInFileState) => void)[] = [];
    api.read.mockImplementation(
      () => new Promise<NameInFileState>((resolve) => answers.push(resolve)),
    );
    const wrapper = mount(EntryEditForm, {
      props: { entry, labels: [], fallbackIcon: "mdi:script-text", isBusy: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { IconField: true, LabelPicker: true },
      },
    });
    await wrapper.setProps({ entry: BAD });
    await flushPromises();

    answers[1]?.(state({ status: "same", alias: "Bad an" }));
    answers[0]?.(state({ status: "differs" }));
    await flushPromises();

    expect(wrapper.find("[data-name-in-file]").exists()).toBe(false);
  });

  it('does not say "angeglichen" when the file said the name already and nothing was written', async () => {
    const wrapper = await mountWith(state({ status: "differs" }));
    api.align.mockResolvedValue([{ entityId: SCRIPT, result: "same" }]);
    api.read.mockResolvedValue(state({ status: "same", alias: "Eingang aus" }));

    await wrapper.find("[data-name-align]").trigger("click");
    await flushPromises();

    const { useToastStore } = await import("@/stores/toastStore");
    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "Nicht angeglichen: Name oder Datei haben sich inzwischen geändert.",
    ]);
  });

  // Session 152, question 4: nothing is written without the way back
  it("says that the version before could not be kept, and that nothing was aligned", async () => {
    const wrapper = await mountWith(state({ status: "differs" }));
    api.align.mockResolvedValue([{ entityId: SCRIPT, result: "noVersion" }]);
    api.read.mockResolvedValue(state({ status: "differs" }));

    await wrapper.find("[data-name-align]").trigger("click");
    await flushPromises();

    const { useToastStore } = await import("@/stores/toastStore");
    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      "Nicht angeglichen: Die Version davor ließ sich nicht sichern.",
    ]);
    expect(wrapper.find("[data-name-align]").exists()).toBe(true);
  });
});

describe("EntryEditForm: changed in Home Assistant meanwhile (Fund 153)", () => {
  it("says so in the cards „Identität“ and „Ort“", async () => {
    const identity = await mountWith(state({ status: "same" }));
    await identity.get("[data-entry-name]").setValue("Mein Name");
    await identity.setProps({ entry: { ...entry, name: "Aus Home Assistant" } });

    const place = mount(EntryPlaceForm, {
      props: { entry, allPaths: [], areas: [], isBusy: false },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    await place.findComponent(PlaceFolderField).vm.$emit("update:modelValue", "Haus");
    await place.setProps({ entry: { ...entry, categoryPath: "Garten" } });

    for (const card of [identity, place]) {
      expect(card.get("[data-overtaken]").text()).toContain(de.save.remoteChanged);
    }
  });
});
