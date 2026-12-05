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

  it("a group helper's settings pale the group itself", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light", members: ["light.a"], selfId: "light.living" }));

    expect(open.misfitHint("light.living")).toBe("Die Gruppe kann nicht in sich selbst");
  });

  it("only the one that showed the group takes it away", () => {
    const open = setUp();
    open.show(token, draft({ kind: "light" }));
    open.hide(Symbol("someone else"));

    expect(open.misfitOf("switch.fan")).toBe("otherKind");

    open.hide(token);
    expect(open.misfitOf("switch.fan")).toBeNull();
  });
});
