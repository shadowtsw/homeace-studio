// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import GroupMembers from "../GroupMembers.vue";

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<never[]>>(() => new Promise(() => {})),
}));
vi.mock("@/services/groupHelpersService", () => ({
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() => Promise.resolve(["mean"])),
}));

const light = (entityId: string, name: string): EntityOption =>
  ({
    entityId,
    name,
    shortName: name,
    domain: "light",
    labels: [],
    labelIds: [],
  }) as unknown as EntityOption;

async function show({ canDrop }: { canDrop: boolean }) {
  useLookupsStore().entities = [light("light.hall", "Flur"), light("light.desk", "Schreibtisch")];
  const wrapper = mount(GroupMembers, {
    props: {
      members: ["light.hall", "light.desk", "light.gone"],
      kind: "light",
      missing: ["light.gone"],
      selfId: "light.group",
      canDrop,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();

  return wrapper;
}

beforeEach(() => setActivePinia(createPinia()));

describe("GroupMembers: a member's name opens its details (owner, 05.12.)", () => {
  it("next to the list a click on the name or ID opens it", async () => {
    const wrapper = await show({ canDrop: true });
    const hall = wrapper.get('[data-group-member="light.hall"] .group-members__main');

    expect(hall.element.tagName).toBe("BUTTON");
    expect(hall.attributes("title")).toBe("„Flur“ öffnen");
    await hall.trigger("click");
    await wrapper
      .get('[data-group-member="light.desk"] .group-members__main small')
      .trigger("click");

    expect(wrapper.emitted("open")).toEqual([["light.hall"], ["light.desk"]]);
  });

  it("arrows and X never open it", async () => {
    const wrapper = await show({ canDrop: true });
    for (const button of wrapper.findAll('[data-group-member="light.desk"] .icon-btn'))
      await button.trigger("click");

    expect(wrapper.emitted("open")).toBeUndefined();
    expect(wrapper.emitted("move")).toBeDefined();
  });

  it("a member HA does not have (any more) opens nothing", async () => {
    const wrapper = await show({ canDrop: true });
    const gone = wrapper.get('[data-group-member="light.gone"] .group-members__main');

    expect(gone.element.tagName).toBe("SPAN");
  });

  it("in a dialog (no drop) nothing opens", async () => {
    const wrapper = await show({ canDrop: false });

    expect(wrapper.findAll("button.group-members__main")).toHaveLength(0);
  });
});
