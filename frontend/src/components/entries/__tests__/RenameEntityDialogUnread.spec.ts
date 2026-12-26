// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchReferences, type EntityReference } from "@/services/renameService";
import type { RenameTarget } from "@/types/entry";

import RenameEntityDialog from "../RenameEntityDialog.vue";

vi.mock("@/services/renameService", () => ({
  fetchReferences: vi.fn<() => Promise<EntityReference[]>>(),
}));

const unread = (more: Partial<EntityReference>): EntityReference => ({
  entityId: "automation.paket",
  name: "Paket",
  kind: "automation",
  count: 0,
  isEditable: false,
  isUnread: true,
  ...more,
});
const evening: EntityReference = {
  entityId: "automation.abends",
  name: "Abends",
  kind: "automation",
  count: 2,
  isEditable: true,
};

async function open(references: EntityReference[]) {
  vi.mocked(fetchReferences).mockResolvedValue(references);
  const wrapper = mount(RenameEntityDialog, {
    props: {
      entry: { entityId: "light.flur", name: "Flur" } as RenameTarget,
      preset: null,
      takenIds: new Set<string>(),
      isBusy: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
});

// Fund 116 and the owner's word of 23.12.: the disabled flows HomeAce could not read are named
// in the dialog too, in one line like under every list of users, not as a row each
describe("RenameEntityDialog: flows HomeAce could not read", () => {
  it("names them in one line below the rows, and no row is theirs", async () => {
    const wrapper = await open([
      evening,
      unread({}),
      unread({ entityId: "script.paket", name: "Paket Skript", kind: "script" }),
    ]);

    const rows = wrapper.findAll(".rename-refs li").map((row) => row.text());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("Abends");
    const hints = wrapper.findAll("[data-deps-unread]");
    expect(hints).toHaveLength(1);
    expect(hints[0]?.text()).toBe(
      "Nicht gelesen: „Paket“, „Paket Skript“. Deaktivierte Automationen und Skripte außerhalb von automations.yaml / scripts.yaml gibt Home Assistant nicht heraus; ob sie das hier benutzen, bitte selbst prüfen.",
    );
  });

  it("they are not counted among the places to rename", async () => {
    const wrapper = await open([evening, unread({})]);

    expect(wrapper.find(".rename__check").text()).toBe("2 Stellen in einem Ablauf mit umbenennen");
  });

  it("gives the other reason for one Home Assistant did not hand out this time", async () => {
    const wrapper = await open([unread({}), unread({ name: "Langsam", isFailed: true })]);

    expect(wrapper.get("[data-deps-unread]").text()).not.toContain("Langsam");
    const failed = wrapper.get("[data-deps-read-failed]").text();
    expect(failed).toContain("Nicht gelesen: „Langsam“.");
    expect(failed).not.toContain("automations.yaml");
  });

  it("only such flows: nobody is known to use the ID, and the line still names them", async () => {
    const wrapper = await open([unread({})]);

    expect(wrapper.text()).toContain(de.renameId.none);
    expect(wrapper.find(".rename-refs li").exists()).toBe(false);
    expect(wrapper.find(".rename__check").exists()).toBe(false);
    expect(wrapper.get("[data-deps-unread]").text()).toContain("„Paket“");
  });

  it("says nothing when every flow could be read", async () => {
    const wrapper = await open([evening]);

    expect(wrapper.find("[data-deps-unread]").exists()).toBe(false);
    expect(wrapper.find("[data-deps-read-failed]").exists()).toBe(false);
  });
});
