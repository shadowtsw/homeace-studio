// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import type { Entry } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

const GROUP = "light.group_a";
const groupEntry = {
  entityId: GROUP,
  name: "Group A",
  kind: "helper",
  domain: "light",
  isGroupHelper: true,
  labels: [],
} as unknown as Entry;
const settings = (members: string[]) => ({ members, hideMembers: false, all: false });

function setUp() {
  let actions!: ReturnType<typeof useEntryActions>;
  mount(
    defineComponent({
      setup() {
        actions = useEntryActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return actions;
}

beforeEach(() => setActivePinia(createPinia()));

describe("useEntryActions: deleting an entry with unsaved edits (review R7)", () => {
  it("leaves nothing unsaved behind, so the browser does not ask about it", async () => {
    const groupDrafts = useGroupDraftsStore();
    groupDrafts.keepEdit({
      entityId: GROUP,
      saved: settings(["light.kitchen"]),
      value: settings(["light.kitchen", "light.hall"]),
      showAgain: [],
    });
    vi.spyOn(useEntriesStore(), "deleteEntry").mockResolvedValue();
    const actions = setUp();

    actions.askDelete(groupEntry);
    await actions.confirmDelete();

    expect(groupDrafts.unsavedIds.has(GROUP)).toBe(false);
    expect(useDraftsStore().unsavedIds.has(GROUP)).toBe(false);
  });

  it("keeps the edits when HA refuses the delete", async () => {
    const groupDrafts = useGroupDraftsStore();
    groupDrafts.keepEdit({
      entityId: GROUP,
      saved: settings(["light.kitchen"]),
      value: settings([]),
      showAgain: [],
    });
    vi.spyOn(useEntriesStore(), "deleteEntry").mockRejectedValue(new Error("refused"));
    const actions = setUp();

    actions.askDelete(groupEntry);
    await actions.confirmDelete();

    expect(groupDrafts.unsavedIds.has(GROUP)).toBe(true);
  });
});
