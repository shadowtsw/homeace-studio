// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import BulkLabelPicker from "../BulkLabelPicker.vue";
import EntityBulkLabelPicker from "../EntityBulkLabelPicker.vue";
import LabelPicker from "../LabelPicker.vue";

const toggleOnEntries = vi.hoisted(() => vi.fn<(options: { refs: object[] }) => Promise<void>>());
vi.mock("@/composables/actions/useLabelActions", () => ({
  useLabelActions: () => ({ toggleOnEntries, counts: { value: {} }, isBusy: { value: false } }),
}));
const isBusy = { value: false };
const applyTo = vi.fn<(options: { entities: object[] }) => Promise<void>>(async () => undefined);

/** HA's own ID → its entity ID right now. */
type Home = Record<string, string>;
function list(home: Home): void {
  const rows = Object.entries(home).map(([registryId, entityId]) => ({
    registryId,
    entityId,
    labels: [],
    labelIds: [],
  }));
  useEntriesStore().entries = rows as unknown as Entry[];
  useLookupsStore().entities = rows as unknown as EntityOption[];
}

/** Both pickers the same way: open, click "wichtig", what was sent. */
const PICKERS = {
  entries: (props: object) => mountWith(BulkLabelPicker, props),
  entities: (props: object) =>
    mountWith(EntityBulkLabelPicker, { ...props, entityActions: { applyTo, isBusy } }),
};
const mountWith = (component: object, props: object) =>
  mount(component, {
    props: { field: document.body, ...props } as never,
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { LabelPicker: true },
    },
  });
const sent = (): unknown => {
  const [entries] = toggleOnEntries.mock.lastCall ?? [];
  const [entities] = applyTo.mock.lastCall ?? [];
  return entries?.refs ?? entities?.entities;
};

it("ticked entities mean the ones of their own list, not the entry that just took over an entity ID", async () => {
  setActivePinia(createPinia());
  list({ a: "x.a" });
  const picker = PICKERS.entities({ entityIds: ["x.a"], isTicked: true });
  // The list of entries is read first; the one of the entities, with the tick, is still from before
  useEntriesStore().entries = [{ registryId: "helper", entityId: "x.a", labels: [] }] as never;
  toggleOnEntries.mockReset();
  picker.findComponent(LabelPicker).vm.$emit("toggle", "wichtig");
  await flushPromises();

  // The backend refuses it: that entity ID is another one's by now
  expect(sent()).toEqual([{ entityId: "x.a", registryId: "a" }]);
});

describe.each(["entries", "entities"] as const)("the open label picker of %s", (kind) => {
  beforeEach(() => {
    setActivePinia(createPinia());
    toggleOnEntries.mockReset();
    applyTo.mockClear();
    list({ a: "x.a", b: "x.b" });
  });

  it("of ticked rows means the ones that are ticked now, also after a chain of new entity IDs (Fund 139)", async () => {
    const picker = PICKERS[kind]({ entityIds: ["x.a", "x.b"], isTicked: true });
    // A got a new one, B took A's old one; the ticks went along
    list({ a: "x.new", b: "x.a" });
    await picker.setProps({ entityIds: ["x.new", "x.a"] } as never);
    picker.findComponent(LabelPicker).vm.$emit("toggle", "wichtig");
    await flushPromises();

    expect(sent()).toEqual([
      { entityId: "x.new", registryId: "a" },
      { entityId: "x.a", registryId: "b" },
    ]);
  });

  it("of a context menu's row still means the one it was opened for", async () => {
    const picker = PICKERS[kind]({ entityIds: ["x.a"], isTicked: false });
    list({ a: "x.new", b: "x.a" });
    picker.findComponent(LabelPicker).vm.$emit("toggle", "wichtig");
    await flushPromises();

    // The backend refuses it: that entity ID is another one's by now
    expect(sent()).toEqual([{ entityId: "x.a", registryId: "a" }]);
  });
});
