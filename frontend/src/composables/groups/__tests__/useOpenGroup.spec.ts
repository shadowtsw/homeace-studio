// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import { useOpenGroup, type OpenGroup } from "../useOpenGroup";

type Api = ReturnType<typeof useOpenGroup>;

/** The pre-filter as a row of the list sees it. */
function setUp(): Api {
  let api: Api | undefined;
  const Row = defineComponent({
    setup() {
      api = useOpenGroup();
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mount(Row, { global: { plugins: [i18n] } });

  return api!;
}

const token = Symbol("test");
const draft = (group: Partial<OpenGroup> = {}): OpenGroup => ({
  kind: null,
  members: [],
  selfId: null,
  ...group,
});

describe("useOpenGroup", () => {
  afterEach(() => setUp().hide(token));

  it("pales nothing while no group is open", () => {
    const open = setUp();

    expect(open.misfitHint("person.anna")).toBeNull();
    expect(open.misfitHint("light.kitchen")).toBeNull();
  });

  it("a new group without a kind pales only what fits no group", () => {
    const open = setUp();
    open.show(token, draft());

    expect(open.misfitHint("light.kitchen")).toBeNull();
    expect(open.misfitHint("switch.fan")).toBeNull();
    expect(open.misfitHint("input_number.level")).toBeNull();
    expect(open.misfitHint("person.anna")).toBe("Diese Art passt in keine Gruppe");
    expect(open.misfitHint("automation.morning")).toBe("Diese Art passt in keine Gruppe");
  });

  it("after the first member it pales what does not fit this kind, with the sign's words", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light", members: ["light.kitchen"] }));

    expect(open.misfitHint("light.hall")).toBeNull();
    expect(open.misfitHint("switch.fan")).toBe("Passt nicht zu einer Leuchten-Gruppe");
    expect(open.misfitHint("light.kitchen")).toBe("Schon in der Gruppe");
    expect(open.misfitOf("person.anna")).toBe("noGroup");
  });

  it("taking all members out again pales only what fits no group", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light", members: ["light.kitchen"] }));
    open.show(token, draft());

    expect(open.misfitHint("switch.fan")).toBeNull();
  });

  it("never pales the open group itself (owner, 05.12.)", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light", members: ["light.a"], selfId: "light.living" }));

    expect(open.misfitOf("light.living")).toBeNull();
    expect(open.misfitHint("light.living")).toBeNull();
    // Another light group still fits; the drop sign keeps saying why the group cannot hold itself
    expect(open.misfitOf("light.other_group")).toBeNull();
  });

  it("the switch under the tabs lasts for this group only: closing it or opening another resets it", () => {
    const open = setUp();
    const view = Symbol("settings view");
    open.show(token, draft({ kind: "light", members: ["light.a"] }));
    expect(open.misfitsChoice.value).toBeNull();

    open.setHidingMisfits(false);
    expect(open.misfitsChoice.value).toBe(false);

    // The same group with one more member: the choice stays
    open.show(token, draft({ kind: "light", members: ["light.a", "light.b"] }));
    expect(open.misfitsChoice.value).toBe(false);

    // Both ways while the group is open
    open.setHidingMisfits(true);
    expect(open.misfitsChoice.value).toBe(true);

    // Clicking another group: back to the setting
    open.keep(view);
    expect(open.misfitsChoice.value).toBeNull();

    open.setHidingMisfits(false);
    open.hide(view);
    expect(open.misfitsChoice.value).toBeNull();
  });

  it("the switch without an open group does nothing", () => {
    const open = setUp();
    open.setHidingMisfits(false);

    expect(open.misfitsChoice.value).toBeNull();
  });

  it("only the one that showed the group takes it away", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light" }));
    open.hide(Symbol("someone else"));

    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    open.hide(token);
    expect(open.misfitOf("switch.fan")).toBeNull();
  });

  it("from group to group: the last group stays while the next loads, then switches straight over", () => {
    const open = setUp();
    const view = Symbol("settings view");
    const membersA = Symbol("members of A");
    const membersB = Symbol("members of B");
    open.show(membersA, draft({ kind: "light", members: ["light.a"], selfId: "light.group_a" }));

    // Group B is clicked: the view keeps A, A's members leave the page
    open.keep(view);
    open.hide(membersA);
    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    // B is loaded: its members show it, no normal state in between
    open.show(membersB, draft({ kind: "switch", members: ["switch.b"], selfId: "switch.group_b" }));
    expect(open.misfitOf("switch.fan")).toBeNull();
    expect(open.misfitOf("light.hall")).toBe("otherKind");
    expect(open.misfitOf("light.group_a")).toBe("otherKind");
    expect(open.misfitOf("switch.group_b")).toBeNull();

    // Leaving the tab later: the view's own hide changes nothing, the members' hide ends it
    open.hide(view);
    expect(open.misfitOf("light.hall")).toBe("otherKind");
    open.hide(membersB);
    expect(open.misfitOf("light.hall")).toBeNull();
  });

  it("keeping without an open group opens none", () => {
    const open = setUp();
    open.keep(token);

    expect(open.misfitOf("person.anna")).toBeNull();
  });
});
