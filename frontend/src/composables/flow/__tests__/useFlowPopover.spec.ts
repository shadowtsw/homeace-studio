// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref, watch } from "vue";

import { i18n } from "@/i18n";
import type { ChipEdit, ChoiceOption, DisplayBlock, FlowChange } from "@/types/editor";

import { useFlowPopover, type BlockExtras } from "../useFlowPopover";

function setup(edit: Partial<ChipEdit>) {
  const changes: FlowChange[] = [];
  const holder: { popover?: ReturnType<typeof useFlowPopover> } = {};
  const Host = defineComponent({
    setup() {
      holder.popover = useFlowPopover({
        catalog: ref(null),
        isTechnicalDetailsVisible: ref(false),
        onChange: (change) => changes.push(change),
      });
      return () => null;
    },
  });
  mount(Host, { global: { plugins: [i18n] } });
  if (!holder.popover) throw new Error("no popover");

  holder.popover.openEditor({
    edit: {
      path: ["triggers", 0, "to"],
      title: "zu",
      editor: { type: "values" },
      value: "on",
      isRemovable: true,
      ...edit,
    },
    anchor: document.body,
  });

  return { popover: holder.popover, changes };
}

describe("useFlowPopover", () => {
  it("sets the value where the chip has it", () => {
    const { popover, changes } = setup({});

    popover.apply({ value: "off" });
    expect(changes).toEqual([{ type: "set", path: ["triggers", 0, "to"], value: "off" }]);
    expect(popover.openEdit.value).toBeNull();
  });

  it("moves it to another field: HA takes only one of 'to' and 'not_to'", () => {
    const { popover, changes } = setup({});

    popover.apply({ value: ["on"], path: ["triggers", 0, "not_to"] });
    expect(changes).toEqual([
      { type: "set", path: ["triggers", 0, "not_to"], value: ["on"] },
      { type: "set", path: ["triggers", 0, "to"], value: undefined },
    ]);
  });

  it("takes nothing away when the new value replaces all of the old one", () => {
    // A fixed time instead of a helper with an offset
    const { popover, changes } = setup({ path: ["triggers", 0, "at", "entity_id"] });

    popover.apply({ value: "07:00:00", path: ["triggers", 0, "at"] });
    expect(changes).toEqual([{ type: "set", path: ["triggers", 0, "at"], value: "07:00:00" }]);
  });

  it("writes a part with the whole it stands in", () => {
    const path = ["actions", 0, "data", "media"];
    const write = (id: unknown) => ({ media_content_id: id });
    const own = [...path, "media_content_id"];
    const { popover, changes } = setup({ path: own, whole: { path, write } });

    popover.apply({ value: "gong.mp3", path: own });
    expect(changes).toEqual([{ type: "set", path, value: { media_content_id: "gong.mp3" } }]);
  });

  it("wraps a value that is only a part of what the config gets", () => {
    const wrap = (offset: unknown) => ({ entity_id: "input_datetime.wecker", offset });
    const { popover, changes } = setup({ path: ["triggers", 0, "at"], value: undefined, wrap });

    popover.apply({ value: "-00:05:00" });
    expect(changes).toEqual([
      {
        type: "set",
        path: ["triggers", 0, "at"],
        value: { entity_id: "input_datetime.wecker", offset: "-00:05:00" },
      },
    ]);
  });

  it("asks the wrapper as well when the value goes: the rest stays", () => {
    const path = ["triggers", 0, "at"];
    const wrap = (offset: unknown) => (offset === undefined ? "input_datetime.wecker" : {});
    const { popover, changes } = setup({ path, value: "-00:05:00", wrap });

    popover.apply({ value: undefined });
    expect(changes).toEqual([{ type: "set", path, value: "input_datetime.wecker" }]);
  });
});

describe("the block menu", () => {
  function menuFor(block: Partial<DisplayBlock>, extras?: BlockExtras) {
    const described: DisplayBlock[] = [];
    const holder: { popover?: ReturnType<typeof useFlowPopover> } = {};
    const Host = defineComponent({
      setup() {
        holder.popover = useFlowPopover({
          catalog: ref(null),
          isTechnicalDetailsVisible: ref(false),
          onChange: () => undefined,
          onDescribe: (shown) => described.push(shown),
          extras: ref(extras),
        });
        return () => null;
      },
    });
    mount(Host, { global: { plugins: [i18n] } });
    const popover = holder.popover!;
    const full: DisplayBlock = {
      id: "actions.0",
      section: "action",
      icon: "mdi-x",
      title: "Wenn / Dann",
      chips: [],
      defaults: [],
      branches: [],
      position: { listPath: ["actions"], index: 0, count: 1 },
      isDisabled: false,
      addable: [],
      isUnknown: false,
      raw: {},
      ...block,
    };
    popover.blockMenus.openBlockMenu({ block: full, anchor: document.body });
    const editor = popover.openEdit.value?.edit.editor;
    const options = editor?.type === "choice" ? editor.options : [];

    return { popover, options, described, full };
  }

  it("offers the description (Fund 17) before duplicating, and hands the block over", () => {
    const { popover, options, described, full } = menuFor({ description: "Taste 1 kurz" });
    const values = options.map((option) => option.value);

    expect(values.indexOf("describe")).toBeLessThan(values.indexOf("duplicate"));
    expect(options.find((option) => option.value === "describe")?.sub).toContain("Taste 1 kurz");

    popover.apply({ value: "describe" });
    expect(described).toEqual([full]);
    expect(popover.openEdit.value).toBeNull();
  });

  it("offers no description where HA takes no alias (a list of triggers)", () => {
    const { options } = menuFor({ isWithoutDescription: true });

    expect(options.some((option) => option.value === "describe")).toBe(false);
  });

  // ---- What a click would replace stands grey, with the reason (0.17.0, G3)
  const FORMULA = "{{ is_state('input_boolean.party', 'on') }}";
  const lockedIn = (options: ChoiceOption[]) =>
    options
      .filter((option) => option.isDisabled)
      .map(({ value, sub, isSubPlain }) => ({ value, sub, isSubPlain }));

  it('greys out "Deaktivieren" where a formula says whether the block is active', () => {
    const { options } = menuFor({ enabledChip: { kind: "value", text: FORMULA } });

    expect(lockedIn(options)).toEqual([
      {
        value: "toggle",
        sub: `${i18n.global.t("flow.kept.enabledFormula")} ${i18n.global.t("flow.kept.inHa")}`,
        isSubPlain: true,
      },
    ]);
  });

  it("names the ingredient, and no way to Home Assistant, in an own blueprint", () => {
    const extras: BlockExtras = {
      options: () => [],
      pick: () => undefined,
      addOptions: () => [],
      addPick: () => undefined,
    };
    const given = menuFor(
      { enabledChip: { kind: "value", text: "Party", input: "party" } },
      extras,
    );
    const formula = menuFor({ enabledChip: { kind: "value", text: FORMULA } }, extras);

    expect(lockedIn(given.options)[0]?.sub).toBe(
      i18n.global.t("flow.kept.enabledInput", { name: "Party" }),
    );
    expect(lockedIn(formula.options)[0]?.sub).toBe(i18n.global.t("flow.kept.enabledFormula"));
  });

  it("greys out both where the item has no room for them (a short form)", () => {
    const { options } = menuFor({ isShortForm: true });
    const sub = `${i18n.global.t("flow.kept.shortForm")} ${i18n.global.t("flow.kept.inHa")}`;

    expect(lockedIn(options)).toEqual([
      { value: "describe", sub, isSubPlain: true },
      { value: "toggle", sub, isSubPlain: true },
    ]);
  });

  it("greys out nothing on a plain block", () => {
    expect(lockedIn(menuFor({}).options)).toEqual([]);
  });
});

describe("a menu that fills in while it is open (0.17.0, Fund 18)", () => {
  it("takes new lines into the open menu, and stops once another opens", async () => {
    const { popover } = setup({});
    const lines = ref([{ value: "a", label: "A" }]);
    const optionsOf = () => {
      const editor = popover.openEdit.value?.edit.editor;
      return editor?.type === "choice" ? editor.options.map((option) => option.value) : null;
    };

    popover.openMenu({
      title: "Werte",
      options: () => lines.value,
      anchor: document.body,
      onPick: () => {},
    });
    const key = popover.openEdit.value?.key;
    lines.value = [...lines.value, { value: "b", label: "B" }];
    await nextTick();

    expect(optionsOf()).toEqual(["a", "b"]);
    expect(popover.openEdit.value?.key).toBe(key);

    popover.openMenu({
      title: "Andere",
      options: [{ value: "x", label: "X" }],
      anchor: document.body,
      onPick: () => {},
    });
    lines.value = [...lines.value, { value: "c", label: "C" }];
    await nextTick();
    expect(optionsOf()).toEqual(["x"]);
  });

  it("replaces the menu once per change, though the lines are new objects every time", async () => {
    const { popover } = setup({});
    const lines = ref([{ value: "a", label: "A" }]);
    popover.openMenu({
      title: "Werte",
      // Like the value menu: every call builds the lines anew
      options: () => lines.value.map((line) => ({ ...line })),
      anchor: document.body,
      onPick: () => {},
    });
    let replaced = 0;
    watch(popover.openEdit, () => replaced++, { flush: "sync" });

    lines.value = [...lines.value, { value: "b", label: "B" }];
    await nextTick();
    await nextTick();

    // Before the fix, replacing the menu ran the watch again: a loop that hung the built app
    expect(replaced).toBe(1);
  });
});
