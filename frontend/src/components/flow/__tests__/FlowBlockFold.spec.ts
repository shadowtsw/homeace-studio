// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope, nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import { useFlowFolds } from "@/composables/flow/useFlowFolds";
import { DESCRIPTION_MAX_LENGTH } from "@/core/flow/descriptions";
import de from "@/locales/de";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";

import FlowBlock from "../FlowBlock.vue";
import { FLOW_EDITING, FLOW_FOLDS, FLOW_TRIGGER_THINGS, type FlowEditing } from "../flowEditing";

function block(changes: Partial<DisplayBlock> & { id: string; title: string }): DisplayBlock {
  return {
    section: "action",
    icon: "mdi-x",
    chips: [],
    defaults: [],
    branches: [],
    position: { listPath: ["actions"], index: 0, count: 1 },
    isDisabled: false,
    addable: [],
    isUnknown: false,
    raw: {},
    ...changes,
  };
}

/** The first "Wenn / Dann" of the SOMRIG automation, a value missing deep inside. */
const ifThen = block({
  id: "actions.0",
  title: "Wenn / Dann",
  branches: [
    {
      label: "Wenn",
      add: [],
      blocks: [
        block({
          id: "actions.0.if.0",
          section: "condition",
          title: "Zustand ist",
          chips: [{ kind: "value", label: "Ereignistyp", text: "1_short_release" }],
        }),
      ],
    },
    {
      label: "Dann",
      add: [],
      blocks: [
        block({ id: "actions.0.then.0", title: "Script-Arbeitszimmer-Licht-hell" }),
        block({
          id: "actions.0.then.1",
          title: "Licht",
          chips: [{ kind: "entity", text: "Entität", isMissing: true }],
        }),
      ],
    },
  ],
});

const flow: DisplayFlow = {
  mode: "single",
  triggers: [],
  conditions: [],
  actions: [ifThen],
  add: {
    triggers: { section: "trigger", listPath: ["triggers"] },
    conditions: { section: "condition", listPath: ["conditions"] },
    actions: { section: "action", listPath: ["actions"] },
  },
};

function setup(shown: DisplayBlock = ifThen, watched: string[] = []) {
  const describe = vi.fn<FlowEditing["describe"]>();
  const stopDescribing = vi.fn<FlowEditing["stopDescribing"]>();
  const describingId = ref<string | null>(null);
  const editing: FlowEditing = {
    isEditable: ref(true),
    openEditor: () => undefined,
    openAddMenu: () => undefined,
    openBlockMenu: () => undefined,
    openTypePicker: () => undefined,
    blockButtons: { optionsOf: () => [], pick: () => undefined },
    dropHoverKey: ref(null),
    dropOpenKeys: ref(new Set<string>()),
    describingId,
    describe,
    stopDescribing,
    addBranch: () => undefined,
    openBranchMenu: () => undefined,
  };
  const folds = effectScope().run(() =>
    useFlowFolds({ flowId: ref("automation.lichtschalter"), flow: ref(flow) }),
  )!;
  const wrapper = mount(FlowBlock, {
    props: { block: shown, isTechnicalDetailsVisible: false },
    attachTo: document.body,
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      provide: {
        [FLOW_EDITING as symbol]: editing,
        [FLOW_FOLDS as symbol]: folds,
        [FLOW_TRIGGER_THINGS as symbol]: computed(() => new Set(watched)),
      },
    },
  });

  return { wrapper, folds, describe, stopDescribing, describingId };
}

describe("FlowBlock folding (Fund 16)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("folds a block with branches to one line, the missing value still in sight", async () => {
    const { wrapper } = setup();
    const arrow = wrapper.get("[data-fold-toggle]");

    expect(arrow.attributes("aria-expanded")).toBe("true");
    expect(arrow.attributes("aria-label")).toBe("Zuklappen");
    expect(wrapper.findAll(".flow-block__branch")).toHaveLength(2);

    await arrow.trigger("click");

    expect(arrow.attributes("aria-expanded")).toBe("false");
    expect(arrow.attributes("aria-label")).toBe("Aufklappen");
    expect(wrapper.findAll(".flow-block__branch")).toHaveLength(0);
    expect(wrapper.get("[data-fold-summary]").text()).toBe(
      "Zustand ist Ereignistyp 1_short_release → Script-Arbeitszimmer-Licht-hell + 1 weiterer",
    );
    expect(wrapper.get("[data-fold-missing]").text()).toBe("Wert fehlt");
    // The head says it is folded, so a drag resting on it can open it
    expect(wrapper.get(".flow-block__head").attributes("data-folded-block")).toBe("actions.0");
  });

  it("keeps an empty loop or group in sight at the folded head (Session 101, F2 and F6)", async () => {
    const empty = (id: string, listPath: (string | number)[], raw: unknown): DisplayBlock =>
      block({
        id,
        title: "Block",
        raw,
        branches: [
          { label: "", blocks: [], add: [{ section: "condition", listPath }] },
          { label: "Dann", blocks: [], add: [] },
        ],
      });
    const folded = async (shown: DisplayBlock) => {
      // Every block starts open: the folds are kept per entry, by the block's id
      localStorage.clear();
      setActivePinia(createPinia());
      const { wrapper } = setup(shown);
      await wrapper.get("[data-fold-toggle]").trigger("click");
      return wrapper.findAll("[data-fold-note]");
    };

    const loop = await folded(
      empty("actions.0", ["actions", 0, "repeat", "while"], { repeat: { while: [] } }),
    );
    expect(loop.map((mark) => mark.text())).toEqual([de.flow.fold.alwaysWhile]);
    // Only the empty loop: not the Wenn around it, which has a condition (counter-review G5)
    expect(de.flow.fold.alwaysWhile).toBe("Schleife ohne Bedingung");
    expect(loop[0]?.attributes("title")).toBe(
      de.flow.branch.alwaysWhile.replace("{lead}", de.flow.branch.leadNoCondition),
    );
    expect(loop[0]?.classes()).not.toContain("flow-fold-mark--quiet");

    const never = await folded(
      empty("actions.0", ["actions", 0, "conditions"], { condition: "or", conditions: [] }),
    );
    expect(never.map((mark) => mark.text())).toEqual([de.flow.fold.emptyGroupNever]);

    // Conditions that are only disabled are still there: the mark does not call the list empty
    const loopPath = ["actions", 0, "repeat", "while"];
    const off = empty("actions.0", loopPath, { repeat: { while: [{ enabled: false }] } });
    const [first, ...others] = off.branches;
    if (!first) throw new Error("The loop needs a list of conditions");
    const inactive = await folded({
      ...off,
      branches: [
        { ...first, blocks: [block({ id: "off", title: "Zustand", isDisabled: true })] },
        ...others,
      ],
    });
    expect(inactive.map((mark) => mark.text())).toEqual(["Schleife ohne aktive Bedingung"]);

    const met = await folded(
      empty("actions.0", ["actions", 0, "conditions"], { condition: "and", conditions: [] }),
    );
    expect(met.map((mark) => mark.text())).toEqual([de.flow.fold.emptyGroupMet]);
    expect(met[0]?.classes()).toContain("flow-fold-mark--quiet");

    // A loop that has a condition, and the block open, say nothing
    expect(await folded(ifThen)).toHaveLength(0);
  });

  it("offers „+ Sonst“ only while the block is open (Fund 39)", async () => {
    const { wrapper } = setup({
      ...ifThen,
      branchAdds: [{ kind: "fallback", path: ["actions", 0, "else"] }],
    });
    expect(wrapper.findAll("[data-branch-add]").map((button) => button.text())).toEqual([
      de.flow.branch.addFallback,
    ]);

    await wrapper.get("[data-fold-toggle]").trigger("click");
    expect(wrapper.find("[data-branch-add]").exists()).toBe(false);
  });

  it("has no arrow on a block without branches", () => {
    const { wrapper } = setup(block({ id: "actions.1", title: "Licht" }));

    expect(wrapper.find("[data-fold-toggle]").exists()).toBe(false);
  });

  it("shows only the description, folded, and the marks of what is wrong inside (Fund 23)", async () => {
    const { wrapper } = setup({ ...ifThen, description: "Taste 1 kurz" });

    expect(wrapper.get("[data-block-description]").text()).toBe("Taste 1 kurz");
    await wrapper.get("[data-fold-toggle]").trigger("click");
    expect(wrapper.find("[data-fold-summary]").exists()).toBe(false);
    expect(wrapper.get("[data-block-description]").text()).toBe("Taste 1 kurz");
    expect(wrapper.get("[data-fold-missing]").text()).toBe("Wert fehlt");
  });

  it("leaves the entity of the triggers out of the condition (Fund 23)", async () => {
    const withEntity = block({
      ...ifThen,
      branches: [
        {
          label: "Wenn",
          add: [],
          blocks: [
            block({
              id: "actions.0.if.0",
              section: "condition",
              title: "Zustand ist",
              raw: { condition: "state", attribute: "event_type" },
              chips: [
                { kind: "entity", text: "schalter e516727" },
                { kind: "value", label: "ist", text: "1_short_release" },
              ],
            }),
          ],
        },
        ifThen.branches[1]!,
      ],
    });
    const { wrapper } = setup(withEntity, ["schalter e516727"]);
    await wrapper.get("[data-fold-toggle]").trigger("click");

    expect(wrapper.get("[data-fold-summary]").text()).toBe(
      "ist 1_short_release → Script-Arbeitszimmer-Licht-hell + 1 weiterer",
    );
  });
});

describe("FlowBlock description (Fund 17)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("is typed in the head: Enter takes it as one line", async () => {
    const { wrapper, describe, describingId } = setup();
    describingId.value = "actions.0";
    await nextTick();
    const input = wrapper.get<HTMLInputElement>("[data-describe-input]");

    expect(document.activeElement).toBe(input.element);
    // The browser drops line breaks itself; tabs and double spaces become one space
    await input.setValue("  Taste 1\t kurz  ");
    await input.trigger("keydown", { key: "Enter" });

    expect(describe).toHaveBeenCalledWith({ block: ifThen, text: "Taste 1 kurz" });
  });

  it("empty removes it, Escape leaves it as it was", async () => {
    const described = { ...ifThen, description: "Alt" };
    const { wrapper, describe, stopDescribing, describingId } = setup(described);
    describingId.value = "actions.0";
    await nextTick();
    const input = wrapper.get("[data-describe-input]");

    await input.setValue("");
    await input.trigger("keydown", { key: "Enter" });
    expect(describe).toHaveBeenCalledWith({ block: described, text: "" });

    const again = setup(described);
    again.describingId.value = "actions.0";
    await nextTick();
    await again.wrapper.get("[data-describe-input]").trigger("keydown", { key: "Escape" });
    expect(again.stopDescribing).toHaveBeenCalled();
    expect(again.describe).not.toHaveBeenCalled();
    expect(stopDescribing).not.toHaveBeenCalled();
  });

  it("stays open over the limit and says why, without cutting the text", async () => {
    const { wrapper, describe, describingId } = setup();
    describingId.value = "actions.0";
    await nextTick();
    const input = wrapper.get<HTMLInputElement>("[data-describe-input]");
    const long = "x".repeat(DESCRIPTION_MAX_LENGTH + 20);

    await input.setValue(long);
    await input.trigger("keydown", { key: "Enter" });

    expect(describe).not.toHaveBeenCalled();
    expect(input.element.value).toBe(long);
    expect(wrapper.get(".flow-block__over").text()).toBe(
      "Höchstens 100 Zeichen, jetzt 120. Enter übernimmt erst, wenn es kürzer ist.",
    );
  });
});
