// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { GroupKind } from "@/constants/groupHelpers";
import de from "@/locales/de";

import GroupFields from "../GroupFields.vue";

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/groupHelpersService", () => ({
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() => Promise.resolve(["mean", "sum"])),
}));

async function show({ kind, hasSections }: { kind: GroupKind; hasSections: boolean }) {
  const wrapper = mount(GroupFields, {
    props: {
      modelValue: { members: [], hideMembers: false, all: false },
      kind,
      missing: [],
      selfId: null,
      canDrop: false,
      hasSections,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();

  return wrapper;
}

beforeEach(() => setActivePinia(createPinia()));

describe("GroupFields: sections like „Eigenschaften“ (owner, 05.12.)", () => {
  it("in the detail column: „Mitglieder“ and „Verhalten“, each with its card", async () => {
    const wrapper = await show({ kind: "light", hasSections: true });

    expect(wrapper.findAll("h3").map((heading) => heading.text())).toEqual([
      "Mitglieder",
      "Verhalten",
    ]);
    const cards = wrapper.findAll(".group-fields__card");
    expect(cards).toHaveLength(2);
    expect(cards[0]?.find(".group-members").exists()).toBe(true);
    expect(cards[1]?.text()).toContain("Mitglieder verstecken");
    expect(cards[1]?.text()).toContain("Alle Entitäten");
  });

  it("the heading says „Mitglieder“, so the members' own label is gone", async () => {
    const wrapper = await show({ kind: "light", hasSections: true });

    expect(wrapper.find(".group-members .field-label").exists()).toBe(false);
  });

  it("a sensor group has „Typ“ and „Nicht-numerisch ignorieren“ under „Verhalten“", async () => {
    const wrapper = await show({ kind: "sensor", hasSections: true });
    const behavior = wrapper.findAll(".group-fields__card")[1]?.text();

    expect(behavior).toContain("Typ");
    expect(behavior).toContain("Nicht-numerisch ignorieren");
  });

  it("flat in a dialog: no heading, the members keep their label", async () => {
    const wrapper = await show({ kind: "light", hasSections: false });

    expect(wrapper.findAll("h3")).toHaveLength(0);
    expect(wrapper.get(".group-members .field-label").text()).toBe("Mitglieder");
  });
});

describe("GroupFields: on/off as switches (docs/ui/layout.md → Edit fields)", () => {
  it("shows no checkbox; a switch sets the value", async () => {
    const wrapper = await show({ kind: "light", hasSections: true });
    const switches = wrapper.findAll("[role=switch]");

    expect(wrapper.find("input[type=checkbox]").exists()).toBe(false);
    expect(switches.map((button) => button.attributes("aria-label"))).toEqual([
      "Mitglieder verstecken",
      "Alle Entitäten",
    ]);
    await switches[0]!.trigger("click");
    expect(wrapper.props("modelValue").hideMembers).toBe(true);
  });
});

describe("GroupFields: one section for a wide page (0.17.0, Fund 31)", () => {
  async function showPart(part: "members" | "behavior") {
    const wrapper = mount(GroupFields, {
      props: {
        modelValue: { members: [], hideMembers: false, all: false },
        kind: "light",
        missing: [],
        selfId: null,
        canDrop: true,
        hasSections: true,
        part,
        isTechnicalDetailsVisible: false,
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    await flushPromises();

    return wrapper;
  }

  it("part „members“ shows only „Mitglieder“ with the drop area", async () => {
    const wrapper = await showPart("members");

    expect(wrapper.findAll("h3").map((heading) => heading.text())).toEqual(["Mitglieder"]);
    expect(wrapper.find(".group-members").exists()).toBe(true);
    expect(wrapper.text()).not.toContain("Mitglieder verstecken");
  });

  it("part „behavior“ shows only „Verhalten“", async () => {
    const wrapper = await showPart("behavior");

    expect(wrapper.findAll("h3").map((heading) => heading.text())).toEqual(["Verhalten"]);
    expect(wrapper.find(".group-members").exists()).toBe(false);
    expect(wrapper.text()).toContain("Mitglieder verstecken");
  });
});
