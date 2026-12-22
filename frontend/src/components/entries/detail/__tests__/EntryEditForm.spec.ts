// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { AlignItem, AlignResult, NameInFileState } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

import EntryEditForm from "../EntryEditForm.vue";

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
