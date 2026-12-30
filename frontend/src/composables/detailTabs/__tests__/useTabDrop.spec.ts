// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { DRAG_KIND, DROP_READY, type Drag } from "@/composables/dragDrop/useDragSession";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { NEW_TAB, useTabDrop } from "../useTabDrop";

const A = "automation.a";
const B = "automation.b";
const DELETED = "automation.deleted";
const LIGHT = "light.hall";
const DISABLED = "light.attic";
const GONE = "Diesen Eintrag gibt es in Home Assistant nicht mehr.";

function setUp(place: "tab" | typeof NEW_TAB) {
  const detailTabs = useDetailTabsStore();
  let drop!: ReturnType<typeof useTabDrop>;
  mount(
    defineComponent({
      setup() {
        drop = useTabDrop(() => (place === NEW_TAB ? NEW_TAB : detailTabs.active));
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return drop.zone;
}

const entry = (entityId: string) => ({ entityId, name: entityId }) as Entry;
const drag = (...ids: string[]) =>
  ({ kind: DRAG_KIND.entry, id: ids[0], ids, look: {} }) as unknown as Drag;
const openIds = () => useDetailTabsStore().tabs.map((tab) => tab.entityId);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  useEntriesStore().entries = [entry(A), entry(B), entry(DELETED)];
  useLookupsStore().entities = [{ entityId: LIGHT, name: "Flur" } as EntityOption];
  useLookupsStore().disabledEntities = [{ entityId: DISABLED, name: "Dach" } as EntityOption];
});

describe("useTabDrop: an empty tab and several rows (0.18, 325 Fund 5)", () => {
  it("five on a fresh row with its one empty tab give five tabs, and the sign says five", () => {
    const ids = [1, 2, 3, 4, 5].map((n) => `automation.a${n}`);
    useEntriesStore().entries = ids.map(entry);
    const zone = setUp(NEW_TAB);
    const dragged = drag(...ids);

    expect(zone.over(dragged, {} as never)).toEqual({
      text: "Loslassen: 5 neue Tabs öffnen",
      isOk: true,
    });
    zone.drop(dragged, {} as never);
    expect(openIds()).toEqual(ids);
    expect(useDetailTabsStore().active.entityId).toBe(ids[4]);
  });

  it("one row alone still gets a tab of its own", () => {
    const zone = setUp(NEW_TAB);

    zone.drop(drag(A), {} as never);
    expect(openIds()).toEqual([null, A]);
  });
});

describe("useTabDrop: an entry deleted in HA while it is dragged (0.18, 278 Fund 3)", () => {
  it.each(["tab", NEW_TAB] as const)("alone on the place „%s“: refused, opens nothing", (place) => {
    const zone = setUp(place);
    const dragged = drag(DELETED);
    expect(zone.over(dragged, {} as never)?.isOk).toBe(true);

    useEntriesStore().entries = [entry(A), entry(B)];

    expect(zone.ready(dragged)).toBe(DROP_READY.no);
    expect(zone.over(dragged, {} as never)).toEqual({ text: GONE, isOk: false });
    zone.drop(dragged, {} as never);
    expect(openIds()).toEqual([null]);
  });

  it("one of several beside the tabs: the others open, and the sign counts only them", () => {
    const zone = setUp(NEW_TAB);
    const dragged = drag(A, DELETED, B);
    useEntriesStore().entries = [entry(A), entry(B)];

    expect(zone.over(dragged, {} as never)).toEqual({
      text: "Loslassen: 2 neue Tabs öffnen",
      isOk: true,
    });
    zone.drop(dragged, {} as never);
    expect(openIds()).toEqual([A, B]);
  });

  it("the grabbed one of two on a tab: the one that is left opens there", () => {
    const zone = setUp("tab");
    const dragged = drag(DELETED, A);
    useEntriesStore().entries = [entry(A), entry(B)];

    expect(zone.over(dragged, {} as never)?.isOk).toBe(true);
    zone.drop(dragged, {} as never);
    expect(openIds()).toEqual([A]);
  });

  it.each([LIGHT, DISABLED])("a plain entity stays welcome, disabled or not (%s)", (entityId) => {
    const zone = setUp(NEW_TAB);
    zone.drop(drag(entityId), {} as never);
    expect(openIds()).toEqual([null, entityId]);
  });
});
