// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { CheckupFinding, CheckupOverview } from "@/services/checkupService";
import type { AlignItem, AlignResult } from "@/services/entriesService";
import { useCheckupStore } from "@/stores/checkupStore";
import { useToastStore } from "@/stores/toastStore";

import CheckupCardView from "../CheckupCardView.vue";

const api = vi.hoisted(() => ({
  align: vi.fn<(items: AlignItem[]) => Promise<AlignResult[]>>(),
  checkup: vi.fn<() => Promise<CheckupOverview>>(),
  running: vi.fn<(entityIds: string[]) => Promise<string[]>>(),
}));

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  alignNames: api.align,
}));
vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchRunning: api.running,
}));
vi.mock("@/services/checkupService", async (original) => ({
  ...(await original<typeof import("@/services/checkupService")>()),
  fetchCheckup: api.checkup,
}));
vi.mock("@/services/versionsService", async (original) => ({
  ...(await original<typeof import("@/services/versionsService")>()),
  fetchTrash: () => Promise.resolve([]),
}));

const finding = (key: string, name: string, fileName: string): CheckupFinding => ({
  key: `nameInFile:script.${key}`,
  kind: "nameInFile",
  entityId: `script.${key}`,
  name,
  entryKind: "script",
  refs: [],
  lastTriggered: null,
  isOn: true,
  failedAt: null,
  error: null,
  fileName,
});

const rows = [
  finding("a", "Eingang aus", "Flur aus"),
  finding("b", "Bad an", "Bad"),
  finding("c", "Küche", "Kochen"),
];

function mountCard() {
  return mount(CheckupCardView, {
    props: { card: "nameInFile", allCategoryPaths: [] },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

beforeEach(() => {
  setActivePinia(createPinia());
  api.align.mockReset();
  api.checkup.mockReset();
  api.running.mockReset().mockResolvedValue([]);
  useCheckupStore().findings = rows;
});

describe('CheckupCardView: "Name in der Datei weicht ab" (0.17.3, question 4b)', () => {
  it('shows each row with the name its file still says, and the number on "Alle angleichen"', () => {
    const wrapper = mountCard();

    expect(wrapper.text()).toContain("In der Datei noch „Flur aus“");
    expect(wrapper.findAll("[data-checkup-align]")).toHaveLength(3);
    expect(wrapper.get("[data-align-all]").text()).toBe("Alle angleichen (3)");
  });

  it("sends exactly the rows it shows, with the names it shows", async () => {
    api.align.mockImplementation((items) =>
      Promise.resolve(items.map(({ entityId }) => ({ entityId, result: "written" as const }))),
    );
    api.checkup.mockResolvedValue({ findings: [], ignoredCount: 0, checkedAt: "" });
    const wrapper = mountCard();

    await wrapper.get("[data-align-all]").trigger("click");
    await flushPromises();

    expect(api.align).toHaveBeenCalledWith([
      { entityId: "script.a", name: "Eingang aus", alias: "Flur aus" },
      { entityId: "script.b", name: "Bad an", alias: "Bad" },
      { entityId: "script.c", name: "Küche", alias: "Kochen" },
    ]);
    expect(useToastStore().toasts.at(-1)?.text).toBe("3 Namen angeglichen");
    expect(wrapper.find("[data-checkup-names]").exists()).toBe(false);
  });

  it("says what was aligned and what not, and why at each row left", async () => {
    api.align.mockResolvedValue([
      { entityId: "script.a", result: "written" },
      { entityId: "script.b", result: "changed" },
      { entityId: "script.c", result: "failed" },
    ]);
    api.checkup.mockResolvedValue({
      findings: [rows[1], rows[2]] as CheckupFinding[],
      ignoredCount: 0,
      checkedAt: "",
    });
    const wrapper = mountCard();

    await wrapper.get("[data-align-all]").trigger("click");
    await flushPromises();

    expect(wrapper.get("[data-align-notice]").text()).toBe(
      "1 angeglichen, 2 nicht. Warum, steht bei den Zeilen.",
    );
    const outcomes = wrapper.findAll("[data-outcome]").map((row) => row.text());
    expect(outcomes).toEqual([
      "Nicht angeglichen: Name oder Datei inzwischen geändert",
      "Nicht angeglichen: Home Assistant hat abgelehnt oder nicht geantwortet",
    ]);
  });

  it("says how far it got when the answer is lost on the way", async () => {
    api.align.mockRejectedValue(new Error("offline"));
    api.checkup.mockResolvedValue({ findings: rows, ignoredCount: 0, checkedAt: "" });
    const wrapper = mountCard();

    await wrapper.get("[data-align-all]").trigger("click");
    await flushPromises();

    expect(wrapper.get("[data-align-notice]").text()).toBe(
      "Abgebrochen, 0 angeglichen. Was noch abweicht, steht unten.",
    );
    expect(wrapper.findAll("[data-outcome]")).toHaveLength(3);
  });

  it("aligns one row by its own button", async () => {
    api.align.mockResolvedValue([{ entityId: "script.b", result: "written" }]);
    api.checkup.mockResolvedValue({ findings: [], ignoredCount: 0, checkedAt: "" });
    const wrapper = mountCard();

    await wrapper.findAll("[data-checkup-align]")[1]?.trigger("click");
    await flushPromises();

    expect(api.align).toHaveBeenCalledWith([
      { entityId: "script.b", name: "Bad an", alias: "Bad" },
    ]);
    expect(useToastStore().toasts.at(-1)?.text).toBe("Name in der Datei angeglichen: „Bad an“");
  });
});

describe('CheckupCardView: "Läuft gerade" on a row before the click (0.17.3, question 6)', () => {
  it("names the rows whose flow runs, and still lets them be aligned", async () => {
    api.running.mockResolvedValue(["script.b"]);
    const wrapper = mountCard();
    await flushPromises();

    expect(api.running).toHaveBeenCalledWith(["script.a", "script.b", "script.c"]);
    const lines = wrapper.findAll("[data-checkup-running]");
    expect(lines).toHaveLength(1);
    expect(lines[0]?.text()).toBe("Läuft gerade: Angleichen bricht den Durchlauf ab");
    expect(wrapper.findAll("[data-checkup-align]")[1]?.attributes("disabled")).toBeUndefined();
  });

  it("does not ask about scenes and helpers, which do not run", async () => {
    useCheckupStore().findings = [{ ...finding("a", "Abend", "Abendlicht"), entryKind: "scene" }];
    mountCard();
    await flushPromises();

    expect(api.running).not.toHaveBeenCalled();
  });
});
