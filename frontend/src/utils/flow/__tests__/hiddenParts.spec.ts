import { describe, expect, it } from "vitest";

import type {
  BlockChip,
  ChipEdit,
  DisplayBlock,
  EditorCatalog,
  Flow,
  FlowChange,
} from "@/types/editor";

import { getAtPath } from "../configPath";
import { applyFlowChange } from "../flowChanges";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

/**
 * No click may replace something the flow does not show (0.17.0, G3). Every block here is clicked
 * through: each chip, "+ Option", "Deaktivieren", "Beschreibung", "Duplizieren", moving.
 */

type Config = Record<string, unknown>;

const texts = {
  yes: "ja",
  no: "nein",
  hours: "h",
  minutes: "min",
  seconds: "s",
  days: "d",
  locale: "de",
  percent: (value: string) => `${value} %`,
  offset: {
    none: "keiner",
    before: (value: string) => `-${value}`,
    after: (value: string) => `+${value}`,
  },
  behaviors: {},
  titles: {
    service: "Aktion ausführen",
    sun: "Sonnenstand",
    zone: "In Zone",
    unknown: "Unbekannt",
  },
  labels: {
    value_template: "Template",
    enabled: "Aktiv, wenn",
    whole_target: "Ziel",
    whole_data: "Daten",
    whole_options: "Optionen",
  },
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
} as unknown as FlowTexts;

const catalog: EditorCatalog = {
  triggers: {
    "motion.detected": {
      name: "Bewegung erkannt",
      description: null,
      target: { entity: [{ domain: ["binary_sensor"] }] },
      fields: {
        for: { name: "Dauer", description: null, required: false, selector: { duration: {} } },
      },
    },
  },
  conditions: {},
  actions: {
    "light.turn_on": {
      name: "Einschalten",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: {
        brightness_pct: {
          name: "Helligkeit",
          description: null,
          required: false,
          selector: { number: { min: 0, max: 100 } },
        },
        transition: {
          name: "Übergang",
          description: null,
          required: true,
          selector: { number: {} },
        },
      },
    },
  },
};

const displayOf = (config: Config) => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config,
    entityNames: { "zone.home": "Zuhause", "person.mara": "Mara", "light.flur": "Flur" },
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog, texts });
};

const firstOf = (config: Config): DisplayBlock => {
  const { triggers, conditions, actions } = displayOf(config);
  const block = [...triggers, ...conditions, ...actions][0];
  if (!block) throw new Error("no block");
  return block;
};

const apply = (config: Config, change: FlowChange): Config => applyFlowChange({ config, change });

/** The texts of everything the block shows, its quiet line included. */
const shownOf = (block: DisplayBlock): string[] =>
  [...block.chips, ...block.defaults, block.enabledChip, block.idChip]
    .filter((chip): chip is BlockChip => chip !== undefined)
    .map((chip) => (chip.label ? `${chip.label}: ${chip.text}` : chip.text));

const editsOf = (block: DisplayBlock): ChipEdit[] => [
  ...[...block.chips, ...block.defaults].flatMap((chip) => (chip.edit ? [chip.edit] : [])),
  ...block.addable,
];

/** Every change one click on the block can send, with what it may replace: the value it shows. */
function clicksOn(block: DisplayBlock): { name: string; change: FlowChange; own?: ChipEdit }[] {
  const { listPath, index } = block.position;
  const path = [...listPath, index];
  const sets = editsOf(block).flatMap((edit) => [
    { name: `set ${edit.title}`, own: edit, change: { ...setOf(edit), value: "x" } },
    { name: `remove ${edit.title}`, own: edit, change: { ...setOf(edit), value: undefined } },
  ]);
  return [
    ...sets,
    { name: "toggle", change: { type: "toggle", listPath, index } },
    { name: "describe", change: { type: "set", path: [...path, "alias"], value: "Notiz" } },
    { name: "duplicate", change: { type: "duplicate", listPath, index } },
  ];
}

const setOf = (edit: ChipEdit) => ({ type: "set" as const, path: edit.path, value: "x" });

/** Every formula of the config, by where it stands. */
function formulasIn(value: unknown): string[] {
  if (typeof value === "string") return value.includes("{{") ? [value] : [];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(formulasIn);
}

/** The clicks after which a formula is gone that was not the value of the clicked chip itself. */
function lossesOf(config: Config): string[] {
  const before = formulasIn(config);
  return clicksOn(firstOf(config)).flatMap(({ name, change, own }) => {
    const after = formulasIn(apply(config, change));
    const replaced = own ? formulasIn(getAtPath({ root: config, path: own.path })) : [];
    const isLost = before.some((text) => !after.includes(text) && !replaced.includes(text));
    return isLost ? [name] : [];
  });
}

const FORMULA = "{{ is_state('input_boolean.party', 'on') }}";
const DATA = "{{ {'brightness_pct': states('input_number.hell') | int} }}";
const TARGET = "{{ {'entity_id': 'light.' ~ states('input_text.raum')} }}";
const light = (more: Config): Config => ({ actions: [{ action: "light.turn_on", ...more }] });

const CASES: [string, Config][] = [
  ["data is a formula", light({ target: { entity_id: "light.flur" }, data: DATA })],
  ["data_template is a formula", light({ data_template: DATA })],
  ["target is a formula", light({ target: TARGET, data: { brightness_pct: 50 } })],
  ["both are formulas", light({ target: TARGET, data: DATA })],
  [
    "data beside a formula in data_template",
    light({ target: { entity_id: "light.flur" }, data: { transition: 2 }, data_template: DATA }),
  ],
  [
    "data_template beside a formula in data",
    light({ target: { entity_id: "light.flur" }, data: DATA, data_template: { transition: 2 } }),
  ],
  [
    "an action named by a formula with both",
    { actions: [{ action: "{{ x }}", target: TARGET, data: DATA }] },
  ],
  ["enabled is a formula (action)", light({ data: { transition: 2 }, enabled: FORMULA })],
  ["enabled is a formula (delay)", { actions: [{ delay: 5, enabled: FORMULA }] }],
  ["enabled is a formula (trigger)", { triggers: [{ trigger: "sun", enabled: FORMULA }] }],
  [
    "enabled is a formula (condition)",
    {
      conditions: [{ condition: "state", entity_id: "light.flur", state: "on", enabled: FORMULA }],
    },
  ],
  ["a condition as plain formula text", { conditions: ["{{ true }}"] }],
  ["a list of steps in a list", { actions: [[{ delay: 5 }, { event: "{{ name }}" }]] }],
  [
    "a condition in a list in a list",
    { conditions: [[{ condition: "template", value_template: "{{ 1 }}" }]] },
  ],
];

describe("no click replaces what the flow does not show (G3)", () => {
  it.each(CASES)("%s", (_name, config) => {
    expect(lossesOf(config)).toEqual([]);
  });

  it.each(CASES)("%s: shown, or the item itself in the technical view", (_name, config) => {
    const block = firstOf(config);
    const seen = [...shownOf(block), block.isUnknown ? JSON.stringify(block.raw) : ""].join("\n");

    for (const formula of formulasIn(config)) expect(seen).toContain(formula);
  });

  it.each(CASES)(
    "%s: a change at another place leaves it character for character",
    (_name, config) => {
      const list = Object.keys(config)[0] ?? "";
      const other = { ...config, [list]: [...(config[list] as unknown[]), { delay: 1 }] };
      const path = [list, 1, "delay"];
      const changed = apply(other, { type: "set", path, value: 9 });

      expect(JSON.stringify((changed[list] as unknown[])[0])).toBe(
        JSON.stringify((config[list] as unknown[])[0]),
      );
      // Moved and copied whole
      const moved = apply(other, { type: "move", listPath: [list], from: 0, to: 1 });
      expect((moved[list] as unknown[])[1]).toEqual((config[list] as unknown[])[0]);
      const copied = apply(other, { type: "duplicate", listPath: [list], index: 0 });
      expect((copied[list] as unknown[])[1]).toEqual((config[list] as unknown[])[0]);
    },
  );
});

describe("a whole target or all fields as one formula (G3)", () => {
  const pathsOf = (block: DisplayBlock) => editsOf(block).map((edit) => edit.path.join("."));

  it("the fields are the formula: the target can be changed, no field is offered or asked for", () => {
    const block = firstOf(light({ target: { entity_id: "light.flur" }, data: DATA }));

    expect(block.readOnly).toBeUndefined();
    expect(shownOf(block)).toEqual(["Flur", `Daten: ${DATA}`]);
    expect(pathsOf(block)).not.toHaveLength(0);
    for (const path of pathsOf(block)) expect(path).toMatch(/^actions\.0\.target\./);
    expect(block.chips.some((chip) => chip.isMissing)).toBe(false);
  });

  it("the target is the formula: the fields can be changed, offered and asked for as ever", () => {
    const block = firstOf(light({ target: TARGET, data: { brightness_pct: 50 } }));

    expect(block.readOnly).toBeUndefined();
    expect(shownOf(block)).toEqual(["Helligkeit: 50", "Übergang", `Ziel: ${TARGET}`]);
    expect(pathsOf(block).sort()).toEqual([
      "actions.0.data.brightness_pct",
      "actions.0.data.transition",
    ]);
    const path = ["actions", 0, "data", "brightness_pct"];
    const config = light({ target: TARGET, data: { brightness_pct: 50 } });
    expect(apply(config, { type: "set", path, value: 80 })).toEqual(
      light({ target: TARGET, data: { brightness_pct: 80 } }),
    );
  });

  it("no target beside a formula for the fields: it may be in there, so offered, not missing", () => {
    const block = firstOf(light({ data: DATA }));

    expect(block.readOnly).toBeUndefined();
    expect(shownOf(block)).toEqual([`Daten: ${DATA}`]);
    expect(pathsOf(block)).toEqual(["actions.0.target.entity_id"]);
  });

  it("both are formulas: nothing is left to change, so the block is only shown", () => {
    const block = firstOf(light({ target: TARGET, data: DATA }));

    expect(block.readOnly).toBe("wholePart");
    expect(editsOf(block)).toEqual([]);
    expect(shownOf(block)).toEqual([`Ziel: ${TARGET}`, `Daten: ${DATA}`]);
    // The menu still works on the whole block
    expect(block.isUnknown).toBe(false);
  });

  // HA takes both keys at once (Session 110, finding 7)
  it.each([
    ["data_template", { data: { brightness_pct: 50 }, data_template: DATA }],
    ["data", { data: DATA, data_template: { brightness_pct: 50 } }],
  ])(
    "%s is a formula beside the other key: both shown, nothing said to be missing",
    (key, more) => {
      const block = firstOf(light({ target: { entity_id: "light.flur" }, ...more }));

      expect(shownOf(block)).toEqual(["Flur", "Helligkeit: 50", `Daten: ${DATA}`]);
      expect(block.chips.some((chip) => chip.isMissing)).toBe(false);
      // No field is offered: the formula may set it
      expect(pathsOf(block).filter((path) => path.startsWith(`actions.0.${key}.`))).toEqual([]);
      expect(block.addable.filter((edit) => edit.path.includes("transition"))).toEqual([]);
    },
  );

  it("options of a trigger as a formula: no field of it is asked for or offered", () => {
    const options = "{{ {'event': 'sunset'} }}";
    const block = firstOf({ triggers: [{ trigger: "sun", options }] });

    expect(shownOf(block)).toEqual([`Optionen: ${options}`]);
    expect(editsOf(block)).toEqual([]);
    expect(block.readOnly).toBe("wholePart");
  });

  // HA's own event is in the sentence of a zone; a click on it changed nothing (Session 111, finding 2)
  it("options of a zone trigger as a formula: what its sentence says has no field", () => {
    const options = "{{ {'event': 'leave'} }}";
    const block = firstOf({ triggers: [{ trigger: "zone", options }] });

    expect(block.chips.length).toBeGreaterThan(1);
    expect(editsOf(block)).toEqual([]);
    expect(block.readOnly).toBe("wholePart");
  });

  it.each([
    ["none", undefined],
    ["null", null],
    ["an empty text", ""],
    ["an empty list", []],
  ])("leaves a block without them as it was (%s)", (_name, data) => {
    const block = firstOf(light({ target: { entity_id: "light.flur" }, data }));

    expect(block.readOnly).toBeUndefined();
    expect(block.addable.map((edit) => edit.title)).toContain("Helligkeit");
  });
});

describe("enabled as HA reads it (G3)", () => {
  const toggled = (enabled: unknown): unknown =>
    apply({ actions: [{ delay: 5, enabled }] }, { type: "toggle", listPath: ["actions"], index: 0 })
      .actions;

  it.each([false, "false", "no", "Off", " 0 ", "disable", 0])("%j is off", (enabled) => {
    const block = firstOf({ actions: [{ delay: 5, enabled }] });

    expect(block.isDisabled).toBe(true);
    expect(block.enabledChip).toBeUndefined();
    expect(toggled(enabled)).toEqual([{ delay: 5 }]);
  });

  it.each([undefined, null, true, "true", "Yes", 1])("%j is on", (enabled) => {
    const block = firstOf({ actions: [{ delay: 5, enabled }] });

    expect(block.isDisabled).toBe(false);
    expect(block.enabledChip).toBeUndefined();
    expect(toggled(enabled)).toEqual([{ delay: 5, enabled: false }]);
  });

  it("a formula is neither: shown under the sentence, and not replaced", () => {
    const block = firstOf({ actions: [{ delay: 5, enabled: FORMULA }] });

    expect(block.isDisabled).toBe(false);
    expect(block.enabledChip).toEqual({ kind: "value", label: "Aktiv, wenn", text: FORMULA });
    expect(toggled(FORMULA)).toEqual([{ delay: 5, enabled: FORMULA }]);
  });
});

describe("an item that is no mapping (G3)", () => {
  it("says so, so the menu can; the template itself stays to be changed", () => {
    const block = firstOf({ conditions: ["{{ true }}"] });

    expect(block.isShortForm).toBe(true);
    expect(block.chips[0]?.edit?.path).toEqual(["conditions", 0]);
    expect(firstOf({ actions: [[{ delay: 5 }]] })).toMatchObject({
      isShortForm: true,
      isUnknown: true,
      raw: [{ delay: 5 }],
    });
    expect(firstOf({ actions: [{ delay: 5 }] }).isShortForm).toBeUndefined();
  });

  // The one place HA takes it: a list of steps as a branch of "Gleichzeitig"
  it("is kept as a branch of parallel as well", () => {
    const config = { actions: [{ parallel: [[{ delay: 5 }, { delay: 6 }], { delay: 7 }] }] };
    const [list, step] = firstOf(config).branches[0]?.blocks ?? [];

    expect(list).toMatchObject({ isShortForm: true, isUnknown: true });
    expect(step?.isShortForm).toBeUndefined();
    const listPath = ["actions", 0, "parallel"];
    expect(apply(config, { type: "toggle", listPath, index: 0 })).toEqual(config);
    const path = [...listPath, 0, "alias"];
    expect(apply(config, { type: "set", path, value: "x" })).toEqual(config);
  });

  it("is never rebuilt by a change inside it", () => {
    const config = { actions: [[{ delay: 5 }, { delay: 6 }]] };

    expect(apply(config, { type: "set", path: ["actions", 0, "alias"], value: "x" })).toEqual(
      config,
    );
  });
});

describe("an alias HA reads as text (G3)", () => {
  it("shows a number, so a description does not replace it unseen", () => {
    expect(firstOf({ actions: [{ delay: 5, alias: 2024 }] }).description).toBe("2024");
  });
});

describe("fields under options (G3)", () => {
  const sunTrigger = { trigger: "sun", options: { event: "sunset", offset: "-00:30:00" } };
  const sunCondition = { condition: "sun", options: { after: "sunset" } };
  const zoneCondition = {
    condition: "zone",
    options: { entity_id: "person.mara", zone: "zone.home" },
  };
  const stateTrigger = { trigger: "state", options: { entity_id: "light.flur", to: "on" } };

  it.each([
    ["sun trigger", "triggers", sunTrigger],
    ["sun condition", "conditions", sunCondition],
    ["zone condition", "conditions", zoneCondition],
    ["state trigger", "triggers", stateTrigger],
  ])("%s: read there, and every change stays there", (_name, list, item) => {
    const config = { [list]: [item] };
    const block = firstOf(config);
    const edits = editsOf(block);

    expect(block.isUnknown).toBe(false);
    // Every value that is set is shown, nothing is asked for
    expect(block.chips.some((chip) => chip.isMissing)).toBe(false);
    expect(block.chips).toHaveLength(Object.keys(item.options).length);
    expect(edits.length).toBeGreaterThan(0);

    for (const edit of edits) {
      const changed = apply(config, setOf(edit))[list] as Config[];
      // No mixed form, which HA refuses: beside the kind there is only `options`
      expect(Object.keys(changed[0] ?? {})).toEqual(Object.keys(item));
    }
  });

  it("offers what fits, like beside the kind", () => {
    const beside = firstOf({ conditions: [{ condition: "sun", after: "sunset" }] });
    const under = firstOf({ conditions: [sunCondition] });

    expect(under.addable.map((edit) => edit.title)).toEqual(
      beside.addable.map((edit) => edit.title),
    );
    expect(editsOf(firstOf({ conditions: [zoneCondition] })).map((edit) => edit.editor)).toEqual(
      editsOf(firstOf({ conditions: [{ condition: "zone", ...zoneCondition.options }] })).map(
        (edit) => edit.editor,
      ),
    );
  });

  it.each([
    ["a mix of both", { condition: "sun", after: "sunset", options: { before: "sunrise" } }],
    ["IDs of triggers under options", { condition: "trigger", options: { id: "an" } }],
  ])("%s: left alone", (_name, item) => {
    const block = firstOf({ conditions: [item] });

    expect(block.isUnknown).toBe(true);
    expect(editsOf(block)).toEqual([]);
  });
});
