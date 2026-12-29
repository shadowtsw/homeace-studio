// @vitest-environment jsdom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
import { EARLIER_NOTE_DELAY_MS } from "@/composables/detailCache/useReconciling";
import { BRIEF_REASON_MS } from "@/composables/forms/useBlockedReason";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";

import EntityDetail from "../EntityDetail.vue";
import EntityDisplayForm from "../EntityDisplayForm.vue";

// Nothing of an entity goes to HA from a state of before (docs/features/detail-cache.md)
const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<EntityProperties>>());
vi.mock("@/services/entitiesService", () => ({ fetchEntityProperties: ask }));
vi.mock("@/services/dependenciesService", () => ({
  fetchDependencies: async (entityId: string) => ({ entityId, uses: [], usedBy: [] }),
}));
vi.mock("@/composables/texts/useCurrentStateText", () => ({
  useCurrentStateText: () => () => "",
}));

const LAMP = "light.lamp";
const OTHER = "light.other";
const propertiesOf = (entityId: string, change: Partial<EntityProperties> = {}) =>
  ({
    entityId,
    registryId: `r-${entityId}`,
    domain: "light",
    name: "Lampe",
    displayName: "Lampe",
    originalName: "Lampe",
    icon: null,
    areaId: null,
    deviceId: "d1",
    deviceName: "Gerät",
    deviceAreaId: null,
    deviceEntityCount: 2,
    labelIds: [],
    aliases: ["Licht"],
    isInRegistry: true,
    isDisabled: false,
    isHidden: false,
    disabledBy: null,
    hiddenBy: null,
    canEnable: true,
    note: null,
    isFavorite: false,
    display: {
      deviceClass: null,
      isDeviceClassChanged: false,
      deviceClassChoices: ["outlet"],
      unit: null,
      unitChoices: [],
      canSetPrecision: false,
      precision: null,
      suggestedPrecision: null,
    },
    ...change,
  }) as unknown as EntityProperties;
const entityOf = (entityId: string) =>
  ({ entityId, name: entityId, domain: "light", state: "on", categoryPath: null }) as EntityOption;

const save = vi.fn<(change: object) => Promise<null>>(async () => null);
const askDisable = vi.fn<(entity: object) => void>();
const askDeviceArea = vi.fn<(properties: object) => void>();
let wrapper: VueWrapper;
let answer: (properties: EntityProperties) => void;
let refuse: (error: unknown) => void;

/** The lamp was open, then another one, and now it is opened again: HA's answer is still out. */
beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  setActivePinia(createPinia());
  for (const spy of [save, askDisable, askDeviceArea]) spy.mockClear();
  ask.mockReset();
  ask.mockImplementation(async (entityId) => propertiesOf(entityId));
  await useEntityDetailStore().load(LAMP);
  await useEntityDetailStore().load(OTHER);
  ask.mockImplementationOnce(
    () => new Promise((resolve, reject) => ((answer = resolve), (refuse = reject))),
  );
  wrapper = mount(EntityDetail, {
    props: {
      entity: entityOf(LAMP),
      isTechnicalDetailsVisible: false,
      allCategoryPaths: [],
      entityActions: { isBusy: ref(false), save, askDisable, askDeviceArea } as never,
      entityMove: {} as never,
      entryActions: {} as never,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { AppIcon: true, IconField: true },
    },
  });
  await flushPromises();
});
afterEach(() => {
  wrapper.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const REASON = de.save.earlier.blocked;
const reasons = (): string[] =>
  wrapper.findAll("[data-blocked-reason]").map((reason) => reason.text());
const nameField = () => wrapper.get<HTMLInputElement>("input[maxlength='100']");

describe("an entity opened again, HA's answer still out", () => {
  it("shows its fields and lets them be edited, but saves nothing and says why (U72)", async () => {
    await nameField().setValue("Neuer Name");
    const button = wrapper.get(".entity-identity button[type=submit]");
    expect(button.classes()).toContain("btn--dimmed");
    expect(button.attributes("title")).toBe(REASON);
    await wrapper.get(".entity-identity").trigger("submit");

    expect(save).not.toHaveBeenCalled();
    expect(reasons()).toEqual([REASON]);

    // It was only just said: still to be read, though saving works by now (Fund 145)
    answer(propertiesOf(LAMP));
    await flushPromises();
    expect(reasons()).toEqual([REASON]);
    expect(button.classes()).not.toContain("btn--dimmed");
    vi.advanceTimersByTime(BRIEF_REASON_MS);
    await flushPromises();
    expect(reasons()).toEqual([]);
    await wrapper.get(".entity-identity").trigger("submit");
    expect(save).toHaveBeenCalledWith({ entityId: LAMP, changes: { name: "Neuer Name" } });
  });

  it("a name given in HA meanwhile stands in the field before saving works", async () => {
    answer(propertiesOf(LAMP, { name: "Aus HA" }));
    await flushPromises();

    expect(nameField().element.value).toBe("Aus HA");
  });

  it("typed before HA answered with another name: the card says so before it is saved over (Fund 144)", async () => {
    const news = () => wrapper.findAll("[data-overtaken]").map((sentence) => sentence.text());
    await nameField().setValue("Lampe 2");
    expect(news()).toEqual([]);

    answer(propertiesOf(LAMP, { name: "Stehlampe" }));
    await flushPromises();
    expect(nameField().element.value).toBe("Lampe 2");
    // Only the card with the edited field
    expect(news()).toEqual([de.save.remoteChanged]);
    expect(wrapper.get(".entity-identity").text()).toContain(de.save.remoteChanged);

    await wrapper.get(".entity-identity button[type=button].btn:not(.btn--small)").trigger("click");
    expect(nameField().element.value).toBe("Stehlampe");
    expect(news()).toEqual([]);
  });

  it("the same for how HA shows it", async () => {
    const shown = wrapper.findComponent(EntityDisplayForm);
    shown.findComponent(SelectField).vm.$emit("update:modelValue", "outlet");
    await flushPromises();
    const { display } = propertiesOf(LAMP);
    answer(
      propertiesOf(LAMP, {
        display: {
          ...display,
          deviceClass: "switch",
          isDeviceClassChanged: true,
          deviceClassChoices: ["outlet", "switch"],
        },
      }),
    );
    await flushPromises();

    expect(shown.find("[data-overtaken]").text()).toBe(de.save.remoteChanged);
  });

  it.each([
    [
      "an alias taken away",
      () => wrapper.get(".visibility-aliases__alias button").trigger("click"),
    ],
    [
      "an alias added",
      async () => {
        await wrapper.get(".visibility-aliases__add input").setValue("Neu");
        await wrapper.get(".visibility-aliases__add").trigger("submit");
        // What was typed is not lost
        expect(wrapper.get<HTMLInputElement>(".visibility-aliases__add input").element.value).toBe(
          "Neu",
        );
      },
    ],
    ["hiding it", () => wrapper.findAll("[role=switch]")[1]?.trigger("click")],
    ["disabling it", () => wrapper.findAll("[role=switch]")[0]?.trigger("click")],
    ["the area of its device", () => wrapper.get(".entity-place__link").trigger("click")],
    ["its folder and area", () => wrapper.get(".entity-place").trigger("submit")],
    ["how HA shows it", () => wrapper.get(".entity-display").trigger("submit")],
  ])("%s has to wait, too", async (_name, act) => {
    await act();
    expect(save).not.toHaveBeenCalled();
    expect(askDisable).not.toHaveBeenCalled();
    expect(askDeviceArea).not.toHaveBeenCalled();
    expect(reasons()).toEqual([REASON]);
  });

  it("HA away: the reason says so, and nothing is saved until HA has answered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    refuse(new ApiError("HA_UNREACHABLE", 503));
    await flushPromises();
    await nameField().setValue("Neuer Name");
    await wrapper.get(".entity-identity").trigger("submit");

    expect(save).not.toHaveBeenCalled();
    expect(reasons()).toEqual([de.save.earlier.blockedAway]);
    expect(wrapper.get("[data-earlier]").text()).toBe(de.save.earlier.away);
  });
});

describe("the quiet line at the bottom", () => {
  const line = (): string | null => {
    const found = wrapper.find("[data-earlier]");
    return found.exists() ? found.text() : null;
  };
  const wait = async (ms: number): Promise<void> => {
    vi.advanceTimersByTime(ms);
    await flushPromises();
  };

  it("a state known to be old says so once HA takes a while, and goes with the answer", async () => {
    // Without the live connection nothing counts as up to date
    await wait(EARLIER_NOTE_DELAY_MS - 1);
    expect(line()).toBeNull();
    await wait(1);
    expect(line()).toBe(de.save.earlier.checking);

    answer(propertiesOf(LAMP));
    await flushPromises();
    expect(line()).toBeNull();
  });

  it("a fresh one says nothing, however long HA takes", async () => {
    answer(propertiesOf(LAMP));
    await flushPromises();
    useDetailCacheStore().setHeard(true);
    await wrapper.setProps({ entity: entityOf(OTHER) });
    await flushPromises();
    ask.mockReturnValueOnce(new Promise(() => undefined));
    await wrapper.setProps({ entity: entityOf(LAMP) });
    await flushPromises();
    // Remembered while HA was not heard: old. The next round is fresh
    await wait(EARLIER_NOTE_DELAY_MS);
    expect(line()).toBe(de.save.earlier.checking);

    ask.mockReturnValueOnce(new Promise(() => undefined));
    await wrapper.setProps({ entity: entityOf(OTHER) });
    await flushPromises();
    await wait(10 * EARLIER_NOTE_DELAY_MS);
    expect(useDetailCacheStore().waitingFor("properties", OTHER)?.isStale).toBe(false);
    expect(line()).toBeNull();
  });
});
