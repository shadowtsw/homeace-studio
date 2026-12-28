// @vitest-environment jsdom
import { mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { h, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import EntryDetailEmpty from "@/components/entries/detail/EntryDetailEmpty.vue";
import { DRAG_KIND, useDragSession, type DragKind } from "@/composables/dragDrop/useDragSession";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import OpenTabsFrame from "../OpenTabsFrame.vue";

const [A, B, C, D, E, F] = ["a", "b", "c", "d", "e", "f"].map((key) => `automation.${key}`) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const DISABLED = "sensor.disabled";
const FULL = "Höchstens 5 Tabs. Schließe einen, um einen neuen zu öffnen.";
const ONE_ONLY = "Auf einen Tab passt ein Eintrag. Mehrere auf „+“ ziehen.";
const LOOK = { icon: null, fallback: "mdi-robot", tone: "", name: "Name" };

const session = useDragSession();
let wrapper: VueWrapper | null = null;

/** The row with these entries open (null: an empty tab), the last one shown. */
async function setUp(shown: readonly (string | null)[]) {
  useEntriesStore().entries = [A, B, C, D, E, F].map(
    (entityId) => ({ entityId, name: `Name ${entityId}`, kind: "automation" }) as unknown as Entry,
  );
  useLookupsStore().disabledEntities = [
    { entityId: DISABLED, name: "Aus", domain: "sensor" } as unknown as EntityOption,
  ];
  const detailTabs = useDetailTabsStore();
  shown.forEach((entityId, index) => {
    if (index > 0) detailTabs.add();
    if (entityId) useStudioStore().selectEntry(entityId);
  });

  wrapper = mount(OpenTabsFrame, {
    attachTo: document.body,
    slots: { default: () => h(EntryDetailEmpty) },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await nextTick();
  return detailTabs;
}

function grab(ids: readonly string[], kind: DragKind = DRAG_KIND.entry): void {
  session.begin({ kind, id: ids[0] ?? "", ids, look: LOOK });
}

const place = {
  tab: (index: number) => wrapper!.findAll(".open-tab")[index]!,
  new: () => wrapper!.get(".open-tabs__new"),
  window: () => wrapper!.get(".entry-detail-empty"),
};
const opened = () => useDetailTabsStore().tabs.map((tab) => tab.entityId);

/** What a place says as soon as the drag starts, and under the pointer. */
function says(target: ReturnType<typeof place.new>) {
  const ready = target.attributes("data-drop");
  const status = session.overElement(target.element);
  return [ready, status?.text ?? null];
}

function drop(target: ReturnType<typeof place.new>): boolean {
  session.overElement(target.element);
  return session.release();
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  if (session.active.value) session.cancel();
  wrapper?.unmount();
  wrapper = null;
});

describe("beside the tabs", () => {
  it("one entry: a new tab, shown at once", async () => {
    const detailTabs = await setUp([A]);
    grab([B]);

    expect(says(place.new())).toEqual(["ok", "Loslassen: In neuem Tab öffnen"]);
    expect(drop(place.new())).toBe(true);
    expect(opened()).toEqual([A, B]);
    expect(detailTabs.active.entityId).toBe(B);
    expect(useStudioStore().selectedEntityId).toBe(B);
  });

  it("„+“ belongs to the same place", async () => {
    await setUp([A]);
    grab([B]);

    expect(session.overElement(wrapper!.get(".open-tabs__add .mdi").element)?.isOk).toBe(true);
  });

  it("several: a tab for each, the last one shown; those open already keep theirs", async () => {
    const detailTabs = await setUp([A]);
    grab([B, A, C]);

    expect(says(place.new())).toEqual(["ok", "Loslassen: 2 neue Tabs öffnen"]);
    drop(place.new());
    expect(opened()).toEqual([A, B, C]);
    expect(detailTabs.active.entityId).toBe(C);
  });

  it("open already: goes to its tab, with five open too", async () => {
    const detailTabs = await setUp([A, B, C, D, E]);
    grab([A]);

    expect(says(place.new())).toEqual(["ok", "Loslassen: Zum offenen Tab"]);
    drop(place.new());
    expect(opened()).toEqual([A, B, C, D, E]);
    expect(detailTabs.active.entityId).toBe(A);
  });

  it("five open: refused with the reason of „+“, nothing opens", async () => {
    await setUp([A, B, C, D, E]);
    grab([F]);

    expect(says(place.new())).toEqual(["no", FULL]);
    expect(drop(place.new())).toBe(false);
    expect(opened()).toEqual([A, B, C, D, E]);
  });

  it.each([
    { open: [A, B, C, D], dragged: [E, F], text: "Nur noch 1 Tab frei" },
    { open: [A, B, C], dragged: [D, E, F], text: "Nur noch 2 Tabs frei" },
  ])("too many for the room left: $text", async ({ open, dragged, text }) => {
    await setUp(open);
    grab(dragged);

    expect(says(place.new())).toEqual(["no", text]);
    expect(drop(place.new())).toBe(false);
    expect(opened()).toEqual(open);
  });
});

describe("onto a tab", () => {
  it("replaces what a tab in the background shows, and shows it", async () => {
    const detailTabs = await setUp([A, B]);
    grab([C]);

    expect(says(place.tab(0))).toEqual(["ok", "Loslassen: Tab „Name automation.a“ ersetzen"]);
    drop(place.tab(0));
    expect(opened()).toEqual([C, B]);
    expect(detailTabs.active.entityId).toBe(C);
    expect(useStudioStore().selectedEntityId).toBe(C);
  });

  it("an empty tab is filled, there is nothing to replace", async () => {
    await setUp([A, null]);
    grab([B]);

    expect(says(place.tab(1))).toEqual(["ok", "Loslassen: Hier öffnen"]);
    drop(place.tab(1));
    expect(opened()).toEqual([A, B]);
  });

  it("open in another tab: goes there, this one keeps its entry", async () => {
    const detailTabs = await setUp([A, B]);
    grab([A]);

    expect(says(place.tab(1))).toEqual(["ok", "Loslassen: Zum offenen Tab"]);
    drop(place.tab(1));
    expect(opened()).toEqual([A, B]);
    expect(detailTabs.active.entityId).toBe(A);
  });

  it("several do not fit into one", async () => {
    await setUp([A]);
    grab([B, C]);

    expect(says(place.tab(0))).toEqual(["no", ONE_ONLY]);
    expect(drop(place.tab(0))).toBe(false);
    expect(opened()).toEqual([A]);
  });

  it("one that closed during the drag takes nothing", async () => {
    const detailTabs = await setUp([A, B]);
    const gone = place.tab(0);
    grab([C]);
    session.overElement(gone.element);
    detailTabs.dropGone([A]);

    session.release();
    expect(opened()).toEqual([B]);
    expect(detailTabs.active.entityId).toBe(B);
  });
});

describe("the window of an empty tab", () => {
  it("takes one entry into this tab and says so in the window", async () => {
    await setUp([A, null]);
    grab([B]);

    expect(place.window().find(".entry-detail-empty__sign").exists()).toBe(false);
    expect(says(place.window())).toEqual(["ok", "Loslassen: Hier öffnen"]);
    await nextTick();
    expect(place.window().get(".entry-detail-empty__sign").text()).toBe("Loslassen: Hier öffnen");
    drop(place.window());
    expect(opened()).toEqual([A, B]);
  });

  it("a disabled entity too, the details can show it", async () => {
    await setUp([null]);
    grab([DISABLED], DRAG_KIND.entity);

    expect(says(place.window())).toEqual(["ok", "Loslassen: Hier öffnen"]);
    drop(place.window());
    expect(opened()).toEqual([DISABLED]);
  });

  it("several are refused", async () => {
    await setUp([null]);
    grab([A, B]);

    expect(says(place.window())).toEqual(["no", ONE_ONLY]);
  });

  it("does not answer while its tab shows something", async () => {
    await setUp([A]);
    grab([B]);

    expect(says(place.window())).toEqual(["none", null]);
    expect(drop(place.window())).toBe(false);
  });
});

describe("other drags", () => {
  it.each([
    [DRAG_KIND.device, "Ein Gerät passt nur in eine Kachel"],
    [DRAG_KIND.area, "Ein Bereich passt nur in eine Kachel"],
    [DRAG_KIND.blueprint, "Eine Blueprint geht nur auf einen Ordner"],
    [DRAG_KIND.block, "Ein Baustein bleibt in seinem Ablauf"],
  ])("%s is refused by name everywhere", async (kind, text) => {
    await setUp([A, null]);
    grab(["x"], kind);

    for (const target of [place.tab(0), place.new(), place.window()]) {
      expect(says(target)).toEqual(["no", text]);
      expect(drop(target)).toBe(false);
      grab(["x"], kind);
    }
    expect(opened()).toEqual([A, null]);
  });

  it.each([DRAG_KIND.folder, DRAG_KIND.place])("%s does not concern the tabs", async (kind) => {
    await setUp([A, null]);
    grab(["x"], kind);

    for (const target of [place.tab(0), place.new(), place.window()]) {
      expect(says(target)).toEqual(["none", null]);
    }
  });

  it("letting go elsewhere or Escape changes nothing, and the place is dark again", async () => {
    await setUp([A, B]);
    grab([C]);
    session.overElement(place.tab(0).element);
    await nextTick();
    expect(place.tab(0).classes()).toContain("open-tab--drop");

    session.cancel();
    await nextTick();
    expect(opened()).toEqual([A, B]);
    expect(place.tab(0).classes()).not.toContain("open-tab--drop");
    expect(place.tab(0).attributes("data-drop")).toBeUndefined();
  });
});
