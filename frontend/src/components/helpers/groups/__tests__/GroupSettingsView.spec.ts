// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import de from "@/locales/de";
import type { GroupView } from "@/services/groupHelpersService";
import type { Entry } from "@/types/entry";

import GroupSettingsView from "../GroupSettingsView.vue";

/** Each group's answer waits until the test lets it through, like HA taking a moment. */
const answers = new Map<string, (view: GroupView) => void>();

vi.mock("@/services/editorService", () => ({
  fetchEntities: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/groupHelpersService", () => ({
  fetchSensorGroupTypes: vi.fn<() => Promise<string[]>>(() => Promise.resolve(["mean"])),
  fetchGroup: vi.fn<(entityId: string) => Promise<GroupView>>(
    (entityId) => new Promise((resolve) => answers.set(entityId, resolve)),
  ),
  saveGroup: vi.fn<() => Promise<never>>(),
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
  answers.clear();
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
