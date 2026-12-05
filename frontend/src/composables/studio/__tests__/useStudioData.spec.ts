// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { CATEGORY_FILTER, SCOPE_ALL, SCOPE_ENTITIES } from "@/constants/entries";
import de from "@/locales/de";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";

import { useStudioData } from "../useStudioData";

const entity = (entityId: string): EntityOption =>
  ({
    entityId,
    name: entityId,
    shortName: entityId,
    domain: entityId.split(".")[0],
    state: "on",
    unit: null,
    deviceClass: null,
    options: null,
    deviceId: null,
    deviceName: null,
    areaId: null,
    areaName: null,
    labels: [],
    labelIds: [],
    isHidden: false,
    isDisabled: false,
    categoryPath: null,
    isInRegistry: true,
  }) as EntityOption;

const token = Symbol("group members");

/** The list's data as the studio page has it, with a light, a switch and the sun. */
function setUp() {
  let data: ReturnType<typeof useStudioData> | undefined;
  let open: ReturnType<typeof useOpenGroup> | undefined;
  const Page = defineComponent({
    setup() {
      data = useStudioData();
      open = useOpenGroup();
      return () => null;
    },
  });
  mount(Page, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  useLookupsStore().entities = [entity("light.hall"), entity("switch.fan"), entity("sun.sun")];
  useStudioStore().selectScope(SCOPE_ENTITIES);
  const shown = () => data!.visibleEntities.value.map((e) => e.entityId);

  return { data: data!, open: open!, shown };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => setUp().open.hide(token));

describe("useStudioData: the open group in the „Entitäten“ tab (owner, 05.12.)", () => {
  it("leaves out what cannot join, by default, and says how many", () => {
    const { data, open, shown } = setUp();
    expect(shown()).toEqual(["light.hall", "switch.fan", "sun.sun"]);

    open.show(token, { kind: "light", members: [], selfId: null });

    expect(shown()).toEqual(["light.hall"]);
    expect(data.groupHiddenCount.value).toBe(2);
  });

  it("„Anzeigen“ brings them back (pale) until the group closes", () => {
    const { data, open, shown } = setUp();
    open.show(token, { kind: "light", members: [], selfId: null });
    open.showMisfits();

    expect(shown()).toEqual(["light.hall", "switch.fan", "sun.sun"]);
    expect(data.groupHiddenCount.value).toBe(0);
    expect(useSettingsStore().isHidingGroupMisfits).toBe(true);
  });

  it("the setting off: nothing left out, as in 0.16.0-test4", () => {
    const { data, open, shown } = setUp();
    useSettingsStore().isHidingGroupMisfits = false;
    open.show(token, { kind: "light", members: [], selfId: null });

    expect(shown()).toEqual(["light.hall", "switch.fan", "sun.sun"]);
    expect(data.groupHiddenCount.value).toBe(0);
  });

  it("only in the „Entitäten“ tab: favorites under „Alle“ keep every entity", () => {
    const { data, open, shown } = setUp();
    useEntityExtrasStore().favorites = new Set(["switch.fan"]);
    useStudioStore().selectScope(SCOPE_ALL);
    useStudioStore().selectCategory(CATEGORY_FILTER.favorites);
    open.show(token, { kind: "light", members: [], selfId: null });

    expect(shown()).toEqual(["switch.fan"]);
    expect(data.groupHiddenCount.value).toBe(0);
  });

  it("the open group itself and its members stay; only what cannot join goes", () => {
    const { data, open, shown } = setUp();
    useLookupsStore().entities = [
      entity("light.hall"),
      entity("light.group"),
      entity("switch.fan"),
    ];
    open.show(token, { kind: "light", members: ["light.hall"], selfId: "light.group" });

    // The member stays pale ("Schon in der Gruppe"), the group itself is not pale at all
    expect(shown()).toEqual(["light.hall", "light.group"]);
    expect(data.groupHiddenCount.value).toBe(1);
  });
});
