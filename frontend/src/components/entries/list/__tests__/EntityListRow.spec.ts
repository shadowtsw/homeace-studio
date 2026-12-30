// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import de from "@/locales/de";
import type { EntityOption } from "@/types/editor";

import EntityListRow from "../EntityListRow.vue";
import ListScopeTabs from "../ListScopeTabs.vue";

// The tabs ask whether the device has a mouse (hint about Strg+Klick)
window.matchMedia = () => ({ matches: true }) as MediaQueryList;

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });

const entity = (entityId: string, isDisabled = false): EntityOption =>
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
    isDisabled,
    categoryPath: null,
    isInRegistry: true,
  }) as EntityOption;

function row(item: EntityOption) {
  const wrapper = mount(EntityListRow, {
    props: {
      entity: item,
      isTechnicalDetailsVisible: false,
      isDoubleName: false,
      isAreaShown: true,
      isChecked: false,
      isCheckActive: false,
      isSelected: false,
      isFavorite: false,
    },
    global: { plugins: [i18n()] },
  });

  return {
    wrapper,
    badges: () => wrapper.findAll(".entity-list-row__badge").map((badge) => badge.text()),
    isPale: () => wrapper.get(".entity-list-row").classes().includes("entity-list-row--misfit"),
  };
}

const token = Symbol("group members");
/** Mounted only to reach the open group, which needs i18n for its hints. */
function openGroup() {
  let open: ReturnType<typeof useOpenGroup> | undefined;
  mount({ setup: () => ((open = useOpenGroup()), () => null) }, { global: { plugins: [i18n()] } });

  return open!;
}

describe("EntityListRow: the sign „Mitglied“ while a group is open (0.16.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => openGroup().hide(token));

  it("a member gets the sign, pale like the rows that cannot join", () => {
    openGroup().show(token, { kind: "light", members: ["light.hall"], selfId: null });
    const member = row(entity("light.hall"));

    expect(member.badges()).toEqual([de.entityRow.member]);
    expect(member.isPale()).toBe(true);
  });

  it("what cannot join stays pale without a sign; what can join has neither", () => {
    openGroup().show(token, { kind: "light", members: ["light.hall"], selfId: null });

    const misfit = row(entity("switch.fan"));
    expect(misfit.badges()).toEqual([]);
    expect(misfit.isPale()).toBe(true);

    const fits = row(entity("light.desk"));
    expect(fits.badges()).toEqual([]);
    expect(fits.isPale()).toBe(false);
  });

  it("no group: no sign; a disabled member keeps only „deaktiviert“", () => {
    expect(row(entity("light.hall")).badges()).toEqual([]);

    openGroup().show(token, { kind: "light", members: ["light.hall"], selfId: null });
    expect(row(entity("light.hall", true)).badges()).toEqual([de.entityRow.disabled]);
  });
});

describe("EntityListRow: ticking by clicking the row", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("opens without a key; Strg and ⌘ tick, Shift ticks a range, by mouse and by keyboard", async () => {
    const { wrapper } = row(entity("light.hall"));
    const line = wrapper.get(".entity-list-row");

    for (const keys of [{}, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      await line.trigger("click", keys);
    }
    await line.trigger("keydown.enter", { ctrlKey: true });
    // Fund 155: held down, the key repeats; the tick does not switch to and fro
    await line.trigger("keydown.enter", { ctrlKey: true, repeat: true });

    expect(wrapper.emitted("select")).toEqual([["light.hall"]]);
    expect(wrapper.emitted("check")).toEqual([
      ["light.hall", false],
      ["light.hall", false],
      ["light.hall", true],
      ["light.hall", false],
    ]);
  });

  it("a row that cannot be ticked says why and does not open", async () => {
    const { wrapper } = row({ ...entity("light.hall"), isInRegistry: false });

    await wrapper.get(".entity-list-row").trigger("click", { shiftKey: true });

    expect(wrapper.get("[data-blocked-reason]").text()).toBe(de.entityRow.hintNoFolder);
    expect(wrapper.emitted("check")).toBeUndefined();
    expect(wrapper.emitted("select")).toBeUndefined();
  });

  it("the checkbox ticks once, not twice", async () => {
    const { wrapper } = row(entity("light.hall"));

    await wrapper.get(".entity-list-row__check").trigger("click", { ctrlKey: true });

    expect(wrapper.emitted("check")).toEqual([["light.hall", false]]);
    expect(wrapper.emitted("select")).toBeUndefined();
  });
});

describe("ListScopeTabs: the count when a filter hides some (0.16.3)", () => {
  const counts = { all: 5, automation: 3, script: 0, scene: 1, helper: 1, entities: 7 };
  const tabs = (totals?: Record<string, number>) =>
    mount(ListScopeTabs, {
      props: { scopes: ["entities"], counts, totals },
      global: { plugins: [i18n()] },
    }).findAll(".list-scope-tabs__count");
  const entities = (totals?: Record<string, number>) => tabs(totals).at(-1)!;

  it("shown/all with the tooltip that says how many are hidden", () => {
    const count = entities({ entities: 11 });

    expect(count.text()).toBe("7/11");
    expect(count.attributes("title")).toBe("7 von 11 gezeigt · 4 ausgeblendet");
  });

  it("nothing hidden: only the number, no tooltip", () => {
    const count = entities();

    expect(count.text()).toBe("7");
    expect(count.attributes("title")).toBeUndefined();
  });
});

describe("EntityListRow: a disabled entity can be dragged (0.17.0, Fund 8)", () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => useDragSession().cancel());

  function pointer(type: string, x: number): PointerEvent {
    // jsdom has no PointerEvent; a MouseEvent with the pointer's fields does
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: 10,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
    });
    return Object.assign(event, { pointerType: "mouse", pointerId: 1 }) as PointerEvent;
  }

  it("drags like any other row, and the drop places read that it is disabled", () => {
    document.elementFromPoint = () => null;
    window.requestAnimationFrame = (run: FrameRequestCallback) => (run(0), 1);
    const wrapper = mount(EntityListRow, {
      props: {
        entity: entity("light.keller", true),
        isTechnicalDetailsVisible: false,
        isDoubleName: false,
        isAreaShown: true,
        isChecked: false,
        isCheckActive: false,
        isSelected: false,
        isFavorite: false,
      },
      global: { plugins: [i18n()] },
      attachTo: document.body,
    });

    wrapper.get(".entity-list-row").element.dispatchEvent(pointer("pointerdown", 10));
    window.dispatchEvent(pointer("pointermove", 30));

    expect(useDragSession().active.value?.id).toBe("light.keller");
    expect(usePlainEntityDrag().dragged.value?.isDisabled).toBe(true);
    expect(wrapper.get(".entity-list-row").attributes("title")).toContain(
      "Ziehen: auf einen Ordner",
    );
    wrapper.unmount();
  });
});

describe("EntityListRow: a tick box that cannot tick says why (0.17.0, Fund 19)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("looks locked, ticks nothing, and a click puts the reason in place of the second line", async () => {
    const wrapper = mount(EntityListRow, {
      props: {
        entity: { ...entity("light.yaml_lamp"), isInRegistry: false },
        isTechnicalDetailsVisible: false,
        isDoubleName: false,
        isAreaShown: true,
        isChecked: false,
        isCheckActive: false,
        isSelected: false,
        isFavorite: false,
      },
      global: { plugins: [i18n()] },
    });
    const box = wrapper.get(".entity-list-row__check");
    expect(box.attributes("disabled")).toBeUndefined();
    expect(box.attributes("aria-disabled")).toBe("true");
    expect(wrapper.find("[data-blocked-reason]").exists()).toBe(false);

    await box.trigger("click");

    expect(wrapper.emitted("check")).toBeUndefined();
    expect(wrapper.get("[data-blocked-reason]").text()).toContain("keinen Eintrag in HAs Registry");
  });

  it("a free one ticks as before", async () => {
    const wrapper = mount(EntityListRow, {
      props: {
        entity: entity("light.lamp"),
        isTechnicalDetailsVisible: false,
        isDoubleName: false,
        isAreaShown: true,
        isChecked: false,
        isCheckActive: false,
        isSelected: false,
        isFavorite: false,
      },
      global: { plugins: [i18n()] },
    });

    await wrapper.get(".entity-list-row__check").trigger("click");

    expect(wrapper.emitted("check")?.[0]).toEqual(["light.lamp", false]);
  });
});

describe("EntityListRow: same name twice (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  function secondLine(flags: { isDoubleName: boolean; isTechnicalDetailsVisible?: boolean }) {
    const item = { ...entity("sensor.mitte_temperatur_2"), deviceName: "Thermostat Mitte" };
    const wrapper = mount(EntityListRow, {
      props: {
        entity: item,
        isTechnicalDetailsVisible: false,
        isAreaShown: true,
        isChecked: false,
        isCheckActive: false,
        isSelected: false,
        isFavorite: false,
        ...flags,
      },
      global: { plugins: [i18n()] },
    });

    return wrapper.get(".entity-list-row__sub");
  }

  it("shows the ID in the second line without technical details, as they would", () => {
    const double = secondLine({ isDoubleName: true });
    const technical = secondLine({ isDoubleName: false, isTechnicalDetailsVisible: true });

    expect(double.text()).toBe("sensor.mitte_temperatur_2");
    expect(double.find(".mono").exists()).toBe(true);
    expect(double.html()).toBe(technical.html());
  });

  it("shows it once with technical details on as well", () => {
    const line = secondLine({ isDoubleName: true, isTechnicalDetailsVisible: true });

    expect(line.findAll(".mono")).toHaveLength(1);
    expect(line.text()).toBe("sensor.mitte_temperatur_2");
  });

  it("keeps the device in the second line for a name of its own", () => {
    const line = secondLine({ isDoubleName: false });

    expect(line.text()).toBe("Thermostat Mitte");
    expect(line.find(".mono").exists()).toBe(false);
  });
});
