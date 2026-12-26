import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { BlockChip, DisplayBlock, Flow, FlowKind } from "@/types/editor";

import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const { t } = createI18n({ legacy: false, locale: "de", messages: { de } }).global;

/** The German words, as `useFlowTexts` gives them. */
const triggerIds: FlowTexts["triggerIds"] = {
  quoted: (text) => t("flow.triggerId.quoted", { text }),
  none: (id) => t("flow.triggerId.none", { id }),
  follow: (count) => t("flow.triggerId.follow", { count }, count),
  usedBy: (count) => t("flow.triggerId.usedBy", { count }, count),
  formulaKeeps: (ids) =>
    t("flow.triggerId.formulaKeeps", { ids: ids.map((id) => `„${id}“`).join(", ") }, ids.length),
  inDefaults: (names) => t("flow.triggerId.inDefaults", { names: names.join(", ") }, names.length),
  ownStepsElsewhere: (names) => t("flow.triggerId.ownStepsElsewhere", { names: names.join(", ") }),
  ownAsks: (flows, places, id) =>
    t(
      "flow.triggerId.ownAsks",
      { names: flows.join(", "), places: places.join(", "), id },
      flows.length,
    ),
  ownReads: (flows, places, id) =>
    t(
      "flow.triggerId.ownReads",
      { names: flows.join(", "), places: places.join(", "), id },
      flows.length,
    ),
  allNames: () => "",
};
const base = {
  titles: { trigger: "Ausgelöst durch", state: "Zustand ändert sich", time: "Uhrzeit" },
  labels: { id: "ID", to: "zu", at: "um" },
  choices: {},
  variants: {},
  entity: "Entität",
};
const texts = { ...base, triggerIds } as unknown as FlowTexts;

const MOTION = "binary_sensor.flur_bewegung";
const motion = (to: string, extra: Record<string, unknown> = {}) => ({
  trigger: "state",
  entity_id: MOTION,
  to,
  ...extra,
});
const asks = (id: unknown) => ({ condition: "trigger", id });

function display(config: Record<string, unknown>, { kind = "automation" as FlowKind } = {}) {
  const flow: Flow = {
    entityId: "automation.flurlicht",
    kind,
    config,
    entityNames: { [MOTION]: "Flur Bewegung" },
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog: null, texts });
}

const shown = (chips: BlockChip[]) =>
  chips.map((chip) => ({ text: chip.text, ...(chip.isMissing ? { isMissing: true } : {}) }));
const ifThen = (conditions: unknown[]) => ({
  if: conditions,
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
});
const firstCondition = (block: DisplayBlock | undefined) => block?.branches[0]?.blocks[0];

describe("a trigger's ID in the quiet line (0.17.0, G2)", () => {
  it("shows the ID it has, and edits it as text", () => {
    const flow = display({ triggers: [motion("on", { id: "Flur Bewegung · on" })] });
    const [trigger] = flow.triggers;

    expect(trigger?.idChip).toMatchObject({ label: "ID", text: "„Flur Bewegung · on“" });
    expect(trigger?.idChip?.edit).toMatchObject({
      path: ["triggers", 0, "id"],
      editor: { type: "text", isMultiline: false },
      value: "Flur Bewegung · on",
      isRemovable: true,
      triggerId: { kind: "trigger", triggerPath: ["triggers", 0], from: "Flur Bewegung · on" },
    });
    expect(trigger?.idChip?.edit?.note).toBeUndefined();
    expect(trigger?.idChip?.edit?.keepNote).toBeUndefined();
    // It is not a field of the sentence, and not one to add
    expect(trigger?.addable.map((edit) => edit.title)).not.toContain("ID");
  });

  it("says before the change which conditions follow, and keeps an ID they ask for", () => {
    const flow = display({
      triggers: [motion("on", { id: "flur" })],
      conditions: [asks("flur")],
      actions: [ifThen([asks(["flur", "x"])])],
    });
    const edit = flow.triggers[0]?.idChip?.edit;

    expect(edit?.note).toBe("2 Bedingungen „Ausgelöst durch“ ziehen mit.");
    expect(edit?.keepNote).toBe("Wird von 2 Bedingungen „Ausgelöst durch“ benutzt.");
  });

  it("says that a formula reading the ID keeps the old one (review K1)", () => {
    const flow = display({
      triggers: [motion("on", { id: "flur" })],
      actions: [{ action: "notify.notify", data: { message: "{{ trigger.id }}" } }],
    });

    expect(flow.triggers[0]?.idChip?.edit?.note).toBe(
      "Eine Formel liest die ID: dort bleibt „flur“ stehen.",
    );
  });

  it("does not take a number in a formula for a trigger's number", () => {
    const flow = display({
      triggers: [motion("on")],
      actions: [{ action: "light.turn_on", data: { brightness: "{{ 10 * 0 }}" } }],
    });

    expect(flow.triggers[0]?.addable.at(-1)?.note).toBeUndefined();
  });

  it("offers an ID behind '+ Option' where the trigger has none, following its number", () => {
    const flow = display({ triggers: [motion("on"), motion("off")], conditions: [asks("1")] });
    const [first, second] = flow.triggers;

    expect(first?.idChip).toBeUndefined();
    expect(first?.addable.find((edit) => edit.title === "ID")).toMatchObject({
      path: ["triggers", 0, "id"],
      value: undefined,
      triggerId: { kind: "trigger", triggerPath: ["triggers", 0], from: "0" },
    });
    expect(second?.addable.find((edit) => edit.title === "ID")?.note).toBe(
      "1 Bedingung „Ausgelöst durch“ zieht mit.",
    );
  });

  it("reads an ID that is a number as text, as HA does", () => {
    const flow = display({ triggers: [motion("on", { id: 7 })], conditions: [asks(7)] });

    expect(flow.triggers[0]?.idChip?.text).toBe("„7“");
    expect(shown(flow.conditions[0]?.chips ?? [])).toEqual([
      { text: "„Zustand ändert sich Flur Bewegung zu on“" },
    ]);
  });

  it("gives the triggers in a list of triggers their own places", () => {
    const flow = display({
      triggers: [{ triggers: [motion("on"), motion("off", { id: "aus" })] }],
    });
    const [list] = flow.triggers;
    const [first, second] = list?.branches[0]?.blocks ?? [];

    expect(list?.idChip).toBeUndefined();
    expect(list?.addable).toEqual([]);
    expect(first?.addable.at(-1)?.triggerId).toEqual({
      kind: "trigger",
      triggerPath: ["triggers", 0, "triggers", 0],
      from: "0",
    });
    expect(second?.idChip?.edit?.path).toEqual(["triggers", 0, "triggers", 1, "id"]);
  });

  it("leaves an ID HA would not read as one as it is", () => {
    const flow = display({ triggers: [motion("on", { id: "" }), motion("off", { id: ["a"] })] });

    for (const trigger of flow.triggers) {
      expect(trigger.idChip).toBeUndefined();
      expect(trigger.addable.map((edit) => edit.title)).not.toContain("ID");
    }
  });
});

describe("'Ausgelöst durch' names the triggers by their sentences (0.17.0, G2)", () => {
  const triggers = [
    motion("on", { id: "Flur Bewegung · on" }),
    motion("off", { id: "Flur Bewegung · off", for: "00:05:00" }),
    { trigger: "time", at: "07:00:00" },
  ];

  it("shows the sentence of the trigger it asks for, quoted", () => {
    const flow = display({ triggers, conditions: [asks("Flur Bewegung · on")] });
    const [condition] = flow.conditions;

    expect(condition?.title).toBe("Ausgelöst durch");
    expect(shown(condition?.chips ?? [])).toEqual([
      { text: "„Zustand ändert sich Flur Bewegung zu on“" },
    ]);
    expect(condition?.chips[0]).toMatchObject({ isSentence: true, kind: "value" });
    expect(condition?.chips[0]?.label).toBeUndefined();
  });

  it("names several triggers in one chip, by their number too", () => {
    const flow = display({ triggers, conditions: [asks(["Flur Bewegung · on", "2"])] });

    expect(shown(flow.conditions[0]?.chips ?? [])).toEqual([
      { text: "„Zustand ändert sich Flur Bewegung zu on“, „Uhrzeit um 07:00:00“" },
    ]);
  });

  it("marks an ID no trigger has in orange, one chip each", () => {
    const flow = display({ triggers, conditions: [asks(["Flur Bewegung · on", "abend", "9"])] });

    expect(shown(flow.conditions[0]?.chips ?? [])).toEqual([
      { text: "„Zustand ändert sich Flur Bewegung zu on“" },
      { text: "Kein Auslöser hat die ID „abend“", isMissing: true },
      { text: "Kein Auslöser hat die ID „9“", isMissing: true },
    ]);
  });

  it("names every trigger that shares the ID HA lets several have", () => {
    const flow = display({
      triggers: [motion("on", { id: "flur" }), motion("off", { id: "flur" })],
      conditions: [asks("flur")],
    });

    expect(shown(flow.conditions[0]?.chips ?? [])).toEqual([
      {
        text: "„Zustand ändert sich Flur Bewegung zu on“, „Zustand ändert sich Flur Bewegung zu off“",
      },
    ]);
  });

  it("opens the choice of triggers from every chip, in actions too", () => {
    const flow = display({ triggers, actions: [ifThen([asks(["abend"])])] });
    const condition = firstCondition(flow.actions[0]);

    expect(condition?.chips[0]?.edit).toMatchObject({
      path: ["actions", 0, "if", 0, "id"],
      title: "Ausgelöst durch",
      editor: { type: "choice", options: [], isMultiple: true, isTriggerIds: true },
      value: ["abend"],
      isRemovable: false,
      triggerId: { kind: "condition" },
    });
  });

  it("asks for an ID with the choice of triggers while it has none", () => {
    const flow = display({ triggers, conditions: [{ condition: "trigger" }] });
    const [chip] = flow.conditions[0]?.chips ?? [];

    expect(chip?.isMissing).toBe(true);
    expect(chip?.edit?.triggerId).toEqual({ kind: "condition" });
  });

  it("stays as before in a script, which has no triggers", () => {
    const flow = display({ sequence: [ifThen([asks("abend")])] }, { kind: "script" });
    const chip = firstCondition(flow.actions[0])?.chips[0];

    expect(chip).toMatchObject({ label: "ID", text: "abend" });
    expect(chip?.edit?.editor).toEqual({ type: "values", suggestions: [] });
  });

  it("stays as before in steps shown without their flow's triggers (a blueprint place's)", () => {
    const flow = display({ actions: [ifThen([asks("abend")])] });
    const chip = firstCondition(flow.actions[0])?.chips[0];

    expect(chip).toMatchObject({ label: "ID", text: "abend" });
    expect(chip?.isMissing).toBeUndefined();
  });

  it("marks every ID in orange in an automation without triggers", () => {
    const flow = display({ triggers: [], actions: [ifThen([asks("abend")])] });

    expect(firstCondition(flow.actions[0])?.chips[0]).toMatchObject({
      text: "Kein Auslöser hat die ID „abend“",
      isMissing: true,
    });
  });

  it("stays as before without the words for it", () => {
    const flow = toDisplayFlow({
      flow: {
        entityId: "automation.x",
        kind: "automation",
        config: { triggers, conditions: [asks("Flur Bewegung · on")] },
        entityNames: {},
        isEditable: true,
      },
      catalog: null,
      texts: base as unknown as FlowTexts,
    });

    expect(flow.triggers[0]?.idChip).toBeUndefined();
    expect(flow.conditions[0]?.chips[0]).toMatchObject({ label: "ID", text: "Flur Bewegung · on" });
  });
});
