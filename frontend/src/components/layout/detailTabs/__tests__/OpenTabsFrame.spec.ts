// @vitest-environment jsdom
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { TemplateSettings } from "@/constants/templateHelpers";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";

import OpenTabsFrame from "../OpenTabsFrame.vue";

const IDS = ["automation.a", "script.b", "scene.c", "automation.d", "script.e"];
const FULL = "Höchstens 5 Tabs. Schließe einen, um einen neuen zu öffnen.";

let wrapper: VueWrapper | null = null;

/** The row with these entries open, the last one shown. */
async function setUp(entityIds: readonly string[]) {
  useEntriesStore().entries = IDS.map(
    (entityId) =>
      ({ entityId, name: `Name ${entityId}`, kind: entityId.split(".")[0] }) as unknown as Entry,
  );
  const studio = useStudioStore();
  const detailTabs = useDetailTabsStore();
  const [first, ...others] = entityIds;
  if (first) studio.selectEntry(first);
  detailTabs.openMany(others);

  wrapper = mount(OpenTabsFrame, {
    attachTo: document.body,
    slots: { default: "<p>Details</p>" },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await nextTick();
  return { row: wrapper, studio, detailTabs };
}

const tabs = () => wrapper?.findAll('[role="tab"]') ?? [];
const names = () => tabs().map((tab) => tab.find(".open-tab__name").text());
const selected = () => tabs().findIndex((tab) => tab.attributes("aria-selected") === "true");
const focused = () => tabs().findIndex((tab) => tab.element === document.activeElement);
const add = () => wrapper?.get('[aria-label="Neuer Tab"].btn');
const reason = () => wrapper?.find("[data-blocked-reason]");

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  Reflect.deleteProperty(window, "matchMedia");
});

describe("OpenTabsFrame: the row", () => {
  it("one entry is one tab, and the details are its panel", async () => {
    const { row } = await setUp(["automation.a"]);

    expect(names()).toEqual(["Name automation.a"]);
    const panel = row.get('[role="tabpanel"]');
    expect(panel.text()).toBe("Details");
    expect(panel.attributes("aria-labelledby")).toBe(tabs()[0]?.attributes("id"));
    expect(tabs()[0]?.attributes("aria-controls")).toBe(panel.attributes("id"));
  });

  it("a click shows the tab, and only that one can be reached with the tab key", async () => {
    const { studio } = await setUp(IDS.slice(0, 3));

    await tabs()[0]?.trigger("click");

    expect(studio.selectedEntityId).toBe("automation.a");
    expect(selected()).toBe(0);
    expect(tabs().map((tab) => tab.attributes("tabindex"))).toEqual(["0", "-1", "-1"]);
  });

  it("„+“ opens an empty tab, and the next entry opens in it", async () => {
    const { studio } = await setUp(["automation.a"]);

    await add()?.trigger("click");
    expect(names()).toEqual(["Name automation.a", "Neuer Tab"]);
    expect(selected()).toBe(1);

    studio.selectEntry("script.b");
    await nextTick();
    expect(names()).toEqual(["Name automation.a", "Name script.b"]);
  });

  it("five are the most: „+“ says why and opens nothing, until one is closed", async () => {
    const { row, detailTabs } = await setUp(IDS);
    expect(add()?.attributes("aria-disabled")).toBe("true");
    expect(add()?.attributes("title")).toBe(FULL);
    expect(reason()?.exists()).toBe(false);

    await add()?.trigger("click");
    expect(reason()?.text()).toBe(FULL);
    expect(detailTabs.tabs).toHaveLength(5);

    await row.findAll(".open-tab__close")[0]?.trigger("click");
    expect(reason()?.exists()).toBe(false);
    expect(add()?.attributes("aria-disabled")).toBeUndefined();
  });

  it("the reason goes with a click elsewhere", async () => {
    await setUp(IDS);
    await add()?.trigger("click");
    // onClickOutside takes one click per round of the event loop
    await new Promise((resolve) => setTimeout(resolve));

    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    await nextTick();

    expect(reason()?.exists()).toBe(false);
  });

  it("„x“ closes without a question, and unsaved edits stay with their entry", async () => {
    const { row, studio } = await setUp(IDS.slice(0, 2));
    const drafts = useDraftsStore();
    drafts.keepTemplate({
      entityId: "script.b",
      saved: { state: "1" } as unknown as TemplateSettings,
      value: { state: "2" } as unknown as TemplateSettings,
    });
    await nextTick();
    expect(tabs().map((tab) => tab.find(".open-tab__unsaved").exists())).toEqual([false, true]);

    await row.get('[aria-label="Tab schließen: Name script.b"]').trigger("click");
    await nextTick();

    expect(names()).toEqual(["Name automation.a"]);
    expect(studio.selectedEntityId).toBe("automation.a");
    expect(focused()).toBe(0);
    expect(drafts.unsavedIds.has("script.b")).toBe(true);
  });

  it("a new name is there at once", async () => {
    await setUp(["automation.a"]);
    const store = useEntriesStore();

    store.entries = store.entries.map((entry) => ({ ...entry, name: "Neu" }));
    await nextTick();

    expect(names()).toEqual(["Neu"]);
  });
});

describe("OpenTabsFrame: the keyboard", () => {
  const press = async (key: string, options = {}) => {
    await tabs()[selected()]?.trigger("keydown", { key, ...options });
    await nextTick();
  };

  it("arrow keys go round, Home and End to the first and the last", async () => {
    await setUp(IDS.slice(0, 3));
    const seen: number[] = [];

    for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft", "Home", "End"]) {
      await press(key);
      expect(focused()).toBe(selected());
      seen.push(selected());
    }

    expect(seen).toEqual([0, 1, 0, 2, 0, 2]);
  });

  it("leaves Alt + ← to the browser", async () => {
    await setUp(IDS.slice(0, 3));

    await press("ArrowLeft", { altKey: true });

    expect(selected()).toBe(2);
  });
});

describe("OpenTabsFrame: where there is no row", () => {
  const hasRow = () => wrapper?.find('[role="tablist"]').exists();

  it("a card of the check-up, until an entry opens from it", async () => {
    const { row, studio } = await setUp(["automation.a"]);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    await nextTick();
    expect(hasRow()).toBe(false);
    expect(row.find('[role="tabpanel"]').exists()).toBe(false);

    studio.selectEntry("script.b");
    await nextTick();
    expect(hasRow()).toBe(true);
  });

  it("phones", async () => {
    const query = { matches: true, addEventListener: () => {}, removeEventListener: () => {} };
    window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
    await setUp(["automation.a"]);

    expect(hasRow()).toBe(false);
    expect(wrapper?.text()).toBe("Details");
  });

  it("switched off", async () => {
    await setUp(["automation.a"]);
    useSettingsStore().isTabsEnabled = false;
    await nextTick();

    expect(hasRow()).toBe(false);
  });
});
