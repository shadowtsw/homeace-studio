// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { saveGroup, type GroupView } from "@/services/groupHelpersService";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import GroupFields from "../GroupFields.vue";
import GroupSettingsView from "../GroupSettingsView.vue";

/** Each group's answer waits until the test lets it through, like HA taking a moment. */
const answers = new Map<string, (view: GroupView) => void>();
/** The same for saves. */
const saves = new Map<string, (view: GroupView) => void>();

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<unknown[]>>(() =>
    Promise.resolve([{ entityId: "light.group_a", name: "light.group_a", labels: [] }]),
  ),
}));
vi.mock("@/services/groupHelpersService", () => ({
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() => Promise.resolve(["mean"])),
  fetchGroup: vi.fn<(entityId: string) => Promise<GroupView>>(
    (entityId) => new Promise((resolve) => answers.set(entityId, resolve)),
  ),
  saveGroup: vi.fn<(options: { entityId: string }) => Promise<GroupView>>(
    ({ entityId }) => new Promise((resolve) => saves.set(entityId, resolve)),
  ),
}));

const groupOf = (kind: GroupView["kind"], members: string[]): GroupView => ({
  kind,
  settings: { members, hideMembers: false, all: false },
  missing: [],
});
const entryOf = (entityId: string): Entry =>
  ({ entityId, name: entityId, isGroupHelper: true, labels: [] }) as unknown as Entry;

/** The settings tab, and what a row of the list sees of the open group at every moment. */
function setUp() {
  let open: ReturnType<typeof useOpenGroup> | undefined;
  const Row = defineComponent({
    setup() {
      open = useOpenGroup();
      return () => null;
    },
  });
  const Tab = defineComponent({
    props: { entry: { type: Object as () => Entry, required: true } },
    setup: (props) => () => [
      h(Row),
      h(GroupSettingsView, { entry: props.entry, isTechnicalDetailsVisible: false }),
    ],
  });
  const wrapper = mount(Tab, {
    props: { entry: entryOf("light.group_a") },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });

  return { wrapper, open: open! };
}

beforeEach(() => {
  setActivePinia(createPinia());
  useStudioStore().selectEntry("light.group_a");
  answers.clear();
  saves.clear();
});

describe("GroupSettingsView: the list's pre-filter from group to group (owner, 05.12.)", () => {
  it("never shows the rows normal between two groups", async () => {
    const { wrapper, open } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen"]));
    await flushPromises();
    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    // Group B is clicked; while it loads, the rows stay as they were
    await wrapper.setProps({ entry: entryOf("switch.group_b") });
    await flushPromises();
    expect(wrapper.text()).toContain("Lade");
    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    // B is there: straight into its state
    answers.get("switch.group_b")?.(groupOf("switch", ["switch.fan"]));
    await flushPromises();
    expect(open.misfitOf("switch.fan")).toBe("already");
    expect(open.misfitOf("light.kitchen")).toBe("otherKind");
  });

  it("leaving the tab takes the pre-filter away, also while the next group loads", async () => {
    const { wrapper, open } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", []));
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("light.group_b") });
    await flushPromises();
    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    wrapper.unmount();
    expect(open.misfitOf("switch.fan")).toBeNull();
  });
});

describe("GroupSettingsView: another group opened while one saves (review R2)", () => {
  it("never shows or keeps the saved group's members in the next one", async () => {
    const groupDrafts = useGroupDraftsStore();
    // Unsaved edits of both groups, as switching entries keeps them
    groupDrafts.keepEdit({
      entityId: "light.group_a",
      saved: groupOf("light", ["light.kitchen"]).settings,
      value: groupOf("light", ["light.kitchen", "light.hall"]).settings,
      showAgain: [],
    });
    groupDrafts.keepEdit({
      entityId: "switch.group_b",
      saved: groupOf("switch", ["switch.fan"]).settings,
      value: groupOf("switch", ["switch.fan", "switch.pump"]).settings,
      showAgain: [],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen"]));
    await flushPromises();

    // A is saved; HA takes a moment, and B is opened and loaded meanwhile
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("switch.group_b") });
    await flushPromises();
    answers.get("switch.group_b")?.(groupOf("switch", ["switch.fan"]));
    await flushPromises();

    saves.get("light.group_a")?.(groupOf("light", ["light.kitchen", "light.hall"]));
    await flushPromises();

    expect(groupDrafts.edits["light.group_a"]).toBeUndefined();
    expect(groupDrafts.edits["switch.group_b"]?.value.members).toEqual([
      "switch.fan",
      "switch.pump",
    ]);
    expect(wrapper.text()).not.toContain("light.hall");

    // Saving B sends B's own members
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveGroup)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entityId: "switch.group_b",
        settings: expect.objectContaining({ members: ["switch.fan", "switch.pump"] }),
      }),
    );
  });
});

describe("GroupSettingsView: a member that is a group itself, opened while saving (review R2)", () => {
  it("the saved group's answer stays out of the member group, and the way back works", async () => {
    const groupDrafts = useGroupDraftsStore();
    // A gets a new member, the group "light.group_inner"
    groupDrafts.keepEdit({
      entityId: "light.group_a",
      saved: groupOf("light", ["light.kitchen"]).settings,
      value: groupOf("light", ["light.kitchen", "light.group_inner"]).settings,
      showAgain: [],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen"]));
    await flushPromises();

    // A is saved; while HA takes a moment, its member "light.group_inner" is opened by its name
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    wrapper.findComponent(GroupFields).vm.$emit("open", "light.group_inner");
    const studio = useStudioStore();
    expect(studio.selectedEntityId).toBe("light.group_inner");
    // The detail follows the selection with the same view
    await wrapper.setProps({ entry: entryOf("light.group_inner") });
    await flushPromises();
    answers.get("light.group_inner")?.(groupOf("light", ["light.desk"]));
    await flushPromises();

    saves.get("light.group_a")?.(groupOf("light", ["light.kitchen", "light.group_inner"]));
    await flushPromises();

    expect(wrapper.text()).toContain("light.desk");
    expect(wrapper.text()).not.toContain("light.kitchen");
    expect(groupDrafts.edits["light.group_inner"]).toBeUndefined();
    expect(useDetailTrailStore().backLabel).toBe("light.group_a");
  });
});

describe("GroupSettingsView: back to a group while it saves (0.16.3, Session 27)", () => {
  it("waits for the save, so HA's members from before it never show", async () => {
    useGroupDraftsStore().keepEdit({
      entityId: "light.group_a",
      saved: groupOf("light", ["light.kitchen"]).settings,
      value: groupOf("light", ["light.kitchen", "light.hall"]).settings,
      showAgain: [],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen"]));
    await flushPromises();

    // A saves; the user goes to B and back to A while the save runs
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("switch.group_b") });
    await flushPromises();
    answers.get("switch.group_b")?.(groupOf("switch", ["switch.fan"]));
    await flushPromises();
    answers.clear();
    await wrapper.setProps({ entry: entryOf("light.group_a") });
    await flushPromises();

    // Nothing is asked until the save ends; then HA has both
    expect(answers.has("light.group_a")).toBe(false);
    saves.get("light.group_a")?.(groupOf("light", ["light.kitchen", "light.hall"]));
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen", "light.hall"]));
    await flushPromises();

    expect(wrapper.text()).toContain("light.hall");
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });
});

describe("GroupSettingsView: changed in HA meanwhile (0.17.0, Session 27)", () => {
  it("saves nothing, shows HA's group with the footer note, keeps the edits; saving again overwrites", async () => {
    const kitchen = groupOf("light", ["light.kitchen"]);
    const edited = groupOf("light", ["light.kitchen", "light.hall"]);
    const inHa = groupOf("light", ["light.kitchen", "light.porch"]);
    useGroupDraftsStore().keepEdit({
      entityId: "light.group_a",
      saved: kitchen.settings,
      value: edited.settings,
      showAgain: [],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(kitchen);
    await flushPromises();

    // Someone added the porch light in HA's dialog meanwhile
    vi.mocked(saveGroup).mockRejectedValueOnce(
      new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: "light.group_a" } }),
    );
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveGroup)).toHaveBeenLastCalledWith(
      expect.objectContaining({ base: kitchen.settings }),
    );
    answers.get("light.group_a")?.(inHa);
    await flushPromises();

    expect(wrapper.findComponent(SaveFooter).props("note")).toBe(de.save.remoteChanged);
    expect(wrapper.findComponent(GroupFields).props("modelValue")).toEqual(edited.settings);
    expect(useToastStore().toasts).toEqual([]);

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveGroup)).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: edited.settings, base: inHa.settings }),
    );
  });
});

describe("GroupSettingsView: a saved group and what it counts as in a blueprint (0.17.3)", () => {
  /** The group with one more member in the form, loaded and ready to save. */
  async function editedGroup() {
    const kitchen = groupOf("light", ["light.kitchen"]);
    useGroupDraftsStore().keepEdit({
      entityId: "light.group_a",
      saved: kitchen.settings,
      value: groupOf("light", ["light.kitchen", "light.hall"]).settings,
      showAgain: [],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(kitchen);
    await flushPromises();
    const loadEntities = vi.spyOn(useLookupsStore(), "loadEntities").mockResolvedValue();

    return { wrapper, loadEntities };
  }

  it("reads the entity list again once HA has the new members, not before", async () => {
    const { wrapper, loadEntities } = await editedGroup();

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    // HA still has the old members: reading now would bring their classes
    expect(loadEntities).not.toHaveBeenCalled();

    saves.get("light.group_a")?.(groupOf("light", ["light.kitchen", "light.hall"]));
    await flushPromises();
    expect(loadEntities).toHaveBeenCalledTimes(1);
    expect(loadEntities).toHaveBeenCalledWith(true);
  });

  it("reads nothing again for a save HA refused", async () => {
    const { wrapper, loadEntities } = await editedGroup();

    vi.mocked(saveGroup).mockRejectedValueOnce(new ApiError("GROUP_REFUSED", 400, {}));
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(loadEntities).not.toHaveBeenCalled();
    expect(useToastStore().toasts).toHaveLength(1);
  });
});

describe("GroupSettingsView: where the cards stand (0.17.0, Fund 31)", () => {
  it("Art der Gruppe and Mitglieder (the drop area) left, Verhalten right", async () => {
    const { wrapper } = setUp();
    await flushPromises();
    answers.get("light.group_a")?.(groupOf("light", ["light.kitchen"]));
    await flushPromises();

    const left = wrapper.get('[data-card-column="start"]');
    const right = wrapper.get('[data-card-column="end"]');
    expect(left.findAll("h3").map((heading) => heading.text())).toEqual([
      "Art der Gruppe",
      "Mitglieder",
    ]);
    expect(left.find(".group-members").exists()).toBe(true);
    expect(right.findAll("h3").map((heading) => heading.text())).toEqual(["Verhalten"]);
  });
});

describe("GroupSettingsView: edited on while saving (0.17.1, review finding 2)", () => {
  it("members added and taken out since sending stay unsaved, on the saved group", async () => {
    const ID = "light.group_a";
    const hiding = (members: string[]): GroupView => ({
      ...groupOf("light", members),
      settings: { members, hideMembers: true, all: false },
    });
    const groupDrafts = useGroupDraftsStore();
    // "light.hall" was taken out and is to show again: that is sent
    groupDrafts.keepEdit({
      entityId: ID,
      saved: hiding(["light.kitchen", "light.hall", "light.desk"]).settings,
      value: hiding(["light.kitchen", "light.desk"]).settings,
      showAgain: ["light.hall"],
    });
    const { wrapper } = setUp();
    await flushPromises();
    answers.get(ID)?.(hiding(["light.kitchen", "light.hall", "light.desk"]));
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    const fields = () => wrapper.findComponent(GroupFields);
    fields().vm.$emit("add", "light.porch");
    fields().vm.$emit("remove", "light.desk", true);
    await flushPromises();
    saves.get(ID)?.(hiding(["light.kitchen", "light.desk"]));
    await flushPromises();

    const newer = hiding(["light.kitchen", "light.porch"]).settings;
    expect(fields().props("modelValue")).toEqual(newer);
    expect(groupDrafts.edits[ID]).toMatchObject({
      base: hiding(["light.kitchen", "light.desk"]).settings,
      value: newer,
      showAgain: ["light.desk"],
    });
    expect(wrapper.findComponent(SaveFooter).props("note")).toBeNull();

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveGroup)).toHaveBeenLastCalledWith({
      entityId: ID,
      settings: newer,
      showAgain: ["light.desk"],
      base: hiding(["light.kitchen", "light.desk"]).settings,
    });
  });
});
