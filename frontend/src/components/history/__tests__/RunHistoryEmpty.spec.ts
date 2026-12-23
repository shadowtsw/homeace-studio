// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import type { RunHistory } from "@/services/tracesService";
import type { Entry } from "@/types/entry";

import RunHistoryView from "../RunHistoryView.vue";

const api = vi.hoisted(() => ({
  runs: vi.fn<(entityId: string) => Promise<RunHistory>>(),
}));

vi.mock("@/services/tracesService", async (original) => ({
  ...(await original<typeof import("@/services/tracesService")>()),
  fetchRunHistory: api.runs,
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  fetchEntities: () => Promise.resolve([]),
}));

const entryOf = (more: Partial<Entry>): Entry =>
  ({
    entityId: "automation.flur",
    name: "Flur",
    kind: "automation",
    domain: "automation",
    isDisabled: false,
    ...more,
  }) as unknown as Entry;

async function mountWith(entry: Entry) {
  const wrapper = mount(RunHistoryView, {
    props: {
      entry,
      flow: null,
      isTechnicalDetailsVisible: false,
      isEditable: true,
      hasUnsavedChanges: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

/** The "Verlauf" tab of an automation or script HA kept no runs of (0.17.3, Fund 110). */
describe("RunHistoryView without runs", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    api.runs.mockReset();
    api.runs.mockImplementation((entityId) =>
      Promise.resolve({ entityId, storedTraces: 5, todaysConfig: {}, runs: [] }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("promises the next run to an active automation", async () => {
    const text = (await mountWith(entryOf({}))).find(".history__empty").text();

    expect(text).toContain("Sobald die Automation das nächste Mal auslöst");
  });

  it("says that a disabled automation is not started, instead of promising its next run", async () => {
    const text = (await mountWith(entryOf({ isDisabled: true }))).find(".history__empty").text();

    expect(text).toBe(
      "Kein Durchlauf gespeichert. Die Automation ist deaktiviert: Home Assistant startet sie nicht, bis du sie wieder aktivierst.",
    );
  });

  it("says the same of a disabled script, in its own words", async () => {
    const script = entryOf({ entityId: "script.flur", kind: "script", isDisabled: true });
    const text = (await mountWith(script)).find(".history__empty").text();

    expect(text).toBe(
      "Kein Durchlauf gespeichert. Das Skript ist deaktiviert: Home Assistant startet es nicht, bis du es wieder aktivierst.",
    );
  });

  it("logs no error when HA no longer finds the flow (404): the tab asks to open it again", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    api.runs.mockRejectedValue(new ApiError("FLOW_GONE", 404));

    const wrapper = await mountWith(entryOf({}));

    expect(wrapper.find(".history__note").text()).toContain("ließen sich nicht laden");
    expect(logged).not.toHaveBeenCalled();
  });

  it("still logs every other failure", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    api.runs.mockRejectedValue(new ApiError("INTERNAL_ERROR", 500));

    await mountWith(entryOf({}));

    expect(logged).toHaveBeenCalled();
  });
});
