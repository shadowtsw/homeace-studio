import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock } from "@/types/editor";
import { stateWord, type StateLookup, type StateText } from "@/utils/flow/stateWords";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import { fixedPlacesIn, isFixedState, selectorForEdit } from "../ownPlaces";
import {
  countBlocks,
  markOf,
  markedFlow,
  placesIn,
  placesOfIngredient,
  recipeDisplayFlow,
  targetKeysOf,
  unmarkedFlow,
} from "../recipeFlow";

const texts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value: unknown) => `${String(value)} %`,
  offset: { none: "keiner", before: (v: string) => `-${v}`, after: (v: string) => `+${v}` },
  behaviors: {},
  titles: { state: "Zustand", delay: "Warten", if: "Wenn", unknown: "Unbekannt" },
  labels: { to: "zu", for: "für", if: "wenn", thenBranch: "dann", else: "sonst" },
  choices: {},
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
} as unknown as FlowTexts;

const ingredient = (over: Partial<Ingredient> & { key: string }): Ingredient => ({
  name: over.key,
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing",
  role: "required",
  section: null,
  ...over,
});

const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Light on motion",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  sections: [],
  ingredients: [
    ingredient({ key: "motion", name: "Bewegungsmelder" }),
    ingredient({ key: "light", name: "Licht", selector: { kind: "target", options: {} } }),
    ingredient({
      key: "wait",
      name: "Nachlaufzeit",
      field: "number",
      role: "optional",
      default: 120,
      selector: { kind: "number", options: {} },
    }),
    ingredient({
      key: "dark",
      name: "Dunkel ab",
      field: "number",
      role: "optional",
      default: 30,
      bridges: [{ variable: "dark_from" }],
    }),
    ingredient({
      key: "steps",
      name: "Eigene Schritte",
      field: "slot",
      role: "optional",
      default: [],
      selector: { kind: "action", options: {} },
    }),
  ],
  flow: {
    mode: "restart",
    triggers: [{ trigger: "state", entity_id: inputRef("motion"), to: "on" }],
    conditions: [
      { condition: "template", value_template: "{{ states('sensor.lux') | int < dark_from }}" },
    ],
    actions: [
      { action: "light.turn_on", target: inputRef("light") },
      { delay: inputRef("wait") },
      { choose: [], default: inputRef("steps") },
      inputRef("steps"),
    ],
  },
};

const show = (blocks: DisplayBlock[]): unknown[] =>
  blocks.map((block) => ({
    id: block.id,
    slot: block.slot,
    chips: block.chips.filter((c) => c.input || c.formula).map((c) => [c.text, c.input, c.formula]),
    branches: block.branches.map((branch) => show(branch.blocks)),
  }));

describe("a recipe's flow in the flow view", () => {
  it("replaces every place by a marker, a whole target by one that names entities", () => {
    const flow = markedFlow(recipe);
    expect(flow.triggers).toEqual([
      { trigger: "state", entity_id: "homeace_input.motion", to: "on" },
    ]);
    expect((flow.actions as unknown[])[0]).toEqual({
      action: "light.turn_on",
      target: { entity_id: "homeace_input.light" },
    });
    expect((flow.actions as unknown[])[3]).toEqual({ homeace_slot: "steps" });
    expect((flow.actions as unknown[])[2]).toEqual({
      choose: [],
      default: [{ homeace_slot: "steps", homeace_slot_form: "whole" }],
    });
    // The recipe itself stays as it is
    expect((recipe.flow.actions as unknown[])[1]).toEqual({ delay: inputRef("wait") });
  });

  it("names places by the ingredient, formulas by what they read, slots as blocks", () => {
    const display = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });

    expect(show(display.triggers)).toEqual([
      {
        id: "triggers.0",
        slot: undefined,
        chips: [["Bewegungsmelder", "motion", undefined]],
        branches: [],
      },
    ]);
    expect(show(display.conditions)[0]).toMatchObject({
      chips: [[expect.any(String), undefined, ["dark"]]],
    });
    const actions = show(display.actions);
    expect(actions[0]).toMatchObject({ chips: [["Licht", "light", undefined]] });
    expect(actions[1]).toMatchObject({ chips: [["Nachlaufzeit", "wait", undefined]] });
    expect(actions[3]).toMatchObject({ slot: "steps", chips: [] });
    expect(display.actions[3]?.title).toBe("Eigene Schritte");
    expect(display.actions[3]?.isUnknown).toBe(false);
  });

  it("lists the places top to bottom", () => {
    const display = recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts });
    expect(placesIn(display).map((place) => place.key)).toEqual([
      "motion",
      "dark",
      "light",
      "wait",
      "steps",
      "steps",
    ]);
  });
});

describe("places for own steps as steps of their own (0.17-Fund 15)", () => {
  const withPlace = (flow: Recipe["flow"]): Recipe => ({ ...recipe, flow });

  it("shows `- sequence: !input x` as the place itself and writes it back the same", () => {
    const flow = {
      actions: [{ action: "script.a" }, { sequence: inputRef("steps") }],
    };
    const marked = markedFlow(withPlace(flow));
    expect((marked.actions as unknown[])[1]).toEqual({
      homeace_slot: "steps",
      homeace_slot_form: "sequence",
    });
    expect(unmarkedFlow(marked)).toEqual(flow);
    const display = recipeDisplayFlow({
      recipe: withPlace(flow),
      entityNames: {},
      catalog: null,
      texts,
    });
    expect(display.actions[1]).toMatchObject({ slot: "steps", chips: [] });
  });

  it("alone in its list it stays a step of its own; a whole list stays the input", () => {
    const single = { actions: [{ sequence: inputRef("steps") }] };
    expect(unmarkedFlow(markedFlow(withPlace(single)))).toEqual(single);
    // oxlint-disable-next-line unicorn/no-thenable
    const whole = { actions: [{ if: [], then: inputRef("steps") }] };
    expect(unmarkedFlow(markedFlow(withPlace(whole)))).toEqual(whole);
  });

  it("a whole list with a step added next to it becomes a step of its own (no list in a list)", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const marked = markedFlow(withPlace({ actions: [{ if: [], then: inputRef("steps") }] }));
    const then = (marked.actions as Record<string, unknown[]>[])[0]?.then ?? [];
    then.push({ action: "script.a" });
    expect(unmarkedFlow(marked)).toEqual({
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ if: [], then: [{ sequence: inputRef("steps") }, { action: "script.a" }] }],
    });
  });

  it("a sequence with more than the place stays a sequence", () => {
    const flow = { actions: [{ sequence: inputRef("steps"), alias: "Danach" }] };
    const marked = markedFlow(withPlace(flow));
    expect((marked.actions as unknown[])[0]).toEqual({
      sequence: [{ homeace_slot: "steps", homeace_slot_form: "whole" }],
      alias: "Danach",
    });
    expect(unmarkedFlow(marked)).toEqual(flow);
  });
});

describe("sentences of a recipe's flow (0.17 demo finding 5)", () => {
  const CEILING_ENTITY = "0123456789abcdef0123456789abcdef";
  // "Floor lamp follows the ceiling light" made into a blueprint: devices and one entity are places,
  // the trigger's and the action's entity stay as HA wrote them (registry IDs)
  const devices: Recipe = {
    ...recipe,
    ingredients: [
      ingredient({
        key: "ceiling_light",
        name: "Ceiling light",
        selector: { kind: "device", options: {} },
      }),
      ingredient({
        key: "floor_lamp_gerat",
        name: "Floor lamp (Gerät)",
        selector: { kind: "device", options: {} },
      }),
      ingredient({ key: "floor_lamp", name: "Floor lamp" }),
    ],
    flow: {
      mode: "single",
      triggers: [
        {
          trigger: "device",
          device_id: inputRef("ceiling_light"),
          domain: "light",
          entity_id: CEILING_ENTITY,
          type: "turned_on",
        },
      ],
      conditions: [
        {
          condition: "device",
          device_id: inputRef("floor_lamp_gerat"),
          domain: "light",
          entity_id: inputRef("floor_lamp"),
          type: "is_off",
        },
      ],
      actions: [
        {
          if: [{ condition: "state", entity_id: inputRef("floor_lamp"), state: "off" }],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [{ delay: 5 }],
        },
      ],
    },
  };
  const deviceWords = {
    light: {
      "condition_type.is_off": "Wenn {entity_name} ausgeschaltet ist",
      "trigger_type.turned_on": "Sobald {entity_name} eingeschaltet wird",
    },
  };
  const options = {
    recipe: devices,
    entityNames: { "light.living_room": "Living room light" },
    deviceEntities: { [CEILING_ENTITY]: "light.living_room" },
    catalog: null,
    texts: { ...texts, unknownEntity: "unbekannte Entität" },
    deviceWords,
  };
  const sentences = (flow: ReturnType<typeof recipeDisplayFlow>): string[] =>
    [...flow.triggers, ...flow.conditions, ...flow.actions].map((block) => block.title);
  /** What the flow view shows: sentences, chips and branch labels (not the config behind them). */
  const everything = (flow: ReturnType<typeof recipeDisplayFlow>): string => {
    const shown = (block: DisplayBlock): string[] => [
      block.title,
      ...[...block.chips, ...block.defaults].flatMap((c) => [
        c.label ?? "",
        c.text,
        ...(c.items ?? []),
      ]),
      ...block.branches.flatMap((branch) => [branch.label, ...branch.blocks.flatMap(shown)]),
    ];
    return [...flow.triggers, ...flow.conditions, ...flow.actions].flatMap(shown).join(" | ");
  };

  it("names a place in a sentence by its ingredient, like its chip, never by the marker", () => {
    const display = recipeDisplayFlow(options);

    expect(sentences(display).slice(0, 2)).toEqual([
      "Sobald Living room light eingeschaltet wird",
      "Wenn Floor lamp ausgeschaltet ist",
    ]);
    expect(show(display.conditions)).toEqual([
      expect.objectContaining({
        chips: [["Floor lamp (Gerät)", "floor_lamp_gerat", undefined]],
      }),
    ]);
    expect(everything(display)).not.toContain("homeace_input.");
    expect(everything(display)).not.toContain("unbekannte Entität");
  });

  it("names it by the value while filling in or changing values, by the name while still open", () => {
    const values: Record<string, string> = { floor_lamp: "Stehlampe" };
    const display = recipeDisplayFlow({ ...options, placeText: (key) => values[key] ?? null });

    expect(sentences(display)[1]).toBe("Wenn Stehlampe ausgeschaltet ist");
    expect(everything(display)).not.toContain("homeace_input.");
  });

  it("shows a device block's technical details in the blueprint's form, not with markers", () => {
    const display = recipeDisplayFlow(options);

    expect(display.conditions[0]?.raw).toEqual({
      condition: "device",
      device_id: inputRef("floor_lamp_gerat"),
      domain: "light",
      entity_id: inputRef("floor_lamp"),
      type: "is_off",
    });
  });

  it("says unknown entity only when the home really has no such entity", () => {
    const display = recipeDisplayFlow({ ...options, deviceEntities: {} });

    expect(sentences(display)[0]).toBe("Sobald <unbekannte Entität> eingeschaltet wird");
  });

  it("names the device that stays fixed with a registry ID, not one that is a place (Geräte-Falle)", () => {
    const pinned: Recipe = {
      ...devices,
      flow: {
        ...devices.flow,
        triggers: [{ ...(devices.flow.triggers as object[])[0], device_id: "dev_ceiling" }],
      },
    };
    const display = recipeDisplayFlow({
      ...options,
      recipe: pinned,
      deviceNames: { dev_ceiling: "Ceiling light" },
    });

    expect(display.triggers[0]?.pinnedDevice).toBe("Ceiling light");
    // A saved blueprint whose device is a place: no hint here (proposal in the handover)
    expect(recipeDisplayFlow(options).triggers[0]?.pinnedDevice).toBeUndefined();
    expect(display.conditions[0]?.pinnedDevice).toBeUndefined();
  });

  it("names the device that stays beside an entity ingredient and does nothing (Demo-Fund 1)", () => {
    const conditions = devices.flow.conditions as object[];
    const beside: Recipe = {
      ...devices,
      flow: { ...devices.flow, conditions: [{ ...conditions[0], device_id: "dev_floor" }] },
    };
    const display = recipeDisplayFlow({
      ...options,
      recipe: beside,
      deviceNames: { dev_floor: "Floor lamp" },
    });

    expect(display.conditions[0]?.deviceBesideEntity).toBe("Floor lamp");
    expect(display.conditions[0]?.pinnedDevice).toBeUndefined();
    // A saved blueprint whose device is a place, and a fixed entity: no hint
    expect(recipeDisplayFlow(options).conditions[0]?.deviceBesideEntity).toBeUndefined();
    const fixedEntity: Recipe = {
      ...beside,
      flow: {
        ...beside.flow,
        conditions: [{ ...conditions[0], device_id: "dev_floor", entity_id: "light.floor" }],
      },
    };
    const fixed = recipeDisplayFlow({ ...options, recipe: fixedEntity });
    expect(fixed.conditions[0]?.deviceBesideEntity).toBeUndefined();
  });
});

describe("an edited flow back to places", () => {
  it("turns every marker back into its place, so nothing changes without an edit", () => {
    expect(unmarkedFlow(markedFlow(recipe), targetKeysOf(recipe))).toEqual(recipe.flow);
  });

  it("keeps an entity in a target as it is, never makes the target a plain text", () => {
    const lamp: Recipe = {
      ...recipe,
      ingredients: [ingredient({ key: "lamp", name: "Lampe" })],
      flow: {
        triggers: [{ trigger: "state", entity_id: inputRef("lamp"), to: "off" }],
        actions: [{ action: "light.turn_on", target: { entity_id: inputRef("lamp") } }],
      },
    };
    expect(unmarkedFlow(markedFlow(lamp), targetKeysOf(lamp))).toEqual(lamp.flow);
  });

  it("gives back a field named target as it stood (Fund 162)", () => {
    const text = { kind: "text", options: {} };
    const notice: Recipe = {
      ...recipe,
      ingredients: [
        ingredient({ key: "room", selector: { kind: "select", options: {} } }),
        ingredient({ key: "phone", selector: text }),
        ingredient({ key: "fan", selector: { kind: "target", options: {} } }),
        ingredient({ key: "lamp" }),
      ],
      flow: {
        variables: { target: inputRef("room"), entity_id: inputRef("fan") },
        triggers: [
          { trigger: "motion.detected", target: inputRef("fan") },
          { trigger: "event", event_type: "x", event_data: { target: inputRef("phone") } },
        ],
        actions: [
          { action: "notify.send", data: { target: inputRef("phone"), title: "a" } },
          { action: "notify.send", data: { target: [inputRef("phone")] } },
          { action: "notify.send", data: { target: { entity_id: inputRef("fan") } } },
          { action: "script.x", data: { entity_id: inputRef("fan"), action: "a", target: 1 } },
          { variables: { target: inputRef("room") } },
          { action: "fan.turn_on", target: { entity_id: inputRef("fan") } },
          { action: "fan.turn_on", target: { entity_id: inputRef("fan"), area_id: "hall" } },
          { parallel: [{ service: "light.turn_on", target: inputRef("lamp") }] },
          { action: "light.turn_on", target: { entity_id: [inputRef("lamp")] } },
        ],
      },
    };
    const flow = markedFlow(notice);

    expect(unmarkedFlow(flow, targetKeysOf(notice))).toEqual(notice.flow);
    expect((flow.actions as unknown[])[0]).toEqual({
      action: "notify.send",
      data: { target: "homeace_input.phone", title: "a" },
    });
  });

  it("names the ingredient at a target whatever its form, never the marker", () => {
    const odd: Recipe = {
      ...recipe,
      ingredients: [
        ingredient({ key: "fan", name: "Lüfter", selector: { kind: "target", options: {} } }),
        ingredient({ key: "lamp", name: "Lampe" }),
      ],
      flow: {
        triggers: [],
        actions: [
          { action: "fan.turn_on", target: { entity_id: inputRef("fan") } },
          { action: "light.turn_on", target: inputRef("lamp") },
        ],
      },
    };
    const display = recipeDisplayFlow({ recipe: odd, entityNames: {}, catalog: null, texts });

    expect(show(display.actions)).toMatchObject([
      { chips: [["Lüfter", "fan", undefined]] },
      { chips: [["Lampe", "lamp", undefined]] },
    ]);
    expect(display.actions.map((block) => block.raw)).toEqual(odd.flow.actions);
    expect(JSON.stringify(display.actions.map((block) => block.title))).not.toContain("homeace");
  });

  it("makes a place of a marker the editor put somewhere new", () => {
    const flow = markedFlow(recipe);
    const actions = flow.actions as Record<string, unknown>[];
    actions.push({ action: "light.turn_off", target: markOf("light", { isTarget: true }) });
    actions.push({ delay: markOf("wait") });

    const back = unmarkedFlow(flow, targetKeysOf(recipe)).actions as unknown[];
    expect(back.slice(-2)).toEqual([
      { action: "light.turn_off", target: inputRef("light") },
      { delay: inputRef("wait") },
    ]);
  });
});

describe("fixed values of an own blueprint", () => {
  it("lists values the flow view edits, never places or formulas", () => {
    const withFixed: Recipe = {
      ...recipe,
      flow: {
        ...recipe.flow,
        actions: [...(recipe.flow.actions as unknown[]), { delay: "00:02:00" }],
      },
    };
    const display = recipeDisplayFlow({ recipe: withFixed, entityNames: {}, catalog: null, texts });
    const fixed = fixedPlacesIn(display);
    const paths = fixed.map((place) => place.path);
    expect(paths).toEqual(["actions.4.delay"]);
    expect(fixed[0]?.selector).toEqual({ kind: "duration", options: {} });
    expect(paths).not.toContain("triggers.0.entity_id");
    expect(paths).not.toContain("actions.1.delay");
    expect(paths.every((path) => !path.startsWith("conditions.0"))).toBe(true);
  });

  it("offers values with two kinds as the fixed kind (R36-6: „unter 30“, „um 07:00:00“)", () => {
    const twoKinds: Recipe = {
      ...recipe,
      ingredients: [],
      flow: {
        triggers: [
          { trigger: "numeric_state", entity_id: "sensor.lux", below: 30 },
          { trigger: "time", at: "07:00:00" },
          { trigger: "time", at: ["07:00:00", "08:00:00"] },
          { trigger: "numeric_state", entity_id: "sensor.lux", above: "sensor.limit" },
          { trigger: "state", entity_id: "light.flur", to: "on" },
        ],
        conditions: [{ condition: "time", after: "06:30:00" }],
        actions: [],
      },
    };
    const display = recipeDisplayFlow({ recipe: twoKinds, entityNames: {}, catalog: null, texts });
    const fixed = fixedPlacesIn(display);

    expect(fixed.map((place) => [place.path, place.selector.kind])).toEqual([
      ["triggers.0.below", "number"],
      ["triggers.1.at", "time"],
      ["conditions.0.after", "time"],
    ]);
    // Several times stay fixed; a value of an entity is a thing (R36-7); a state stays fixed
    const paths = fixed.map((place) => place.path);
    expect(paths).not.toContain("triggers.2.at");
    expect(paths).not.toContain("triggers.3.above");
    expect(paths).not.toContain("triggers.4.to");

    // The recipe page says why a state stays fixed (owner 13.12.: "ja ok"); a number never does
    const chips = display.triggers.flatMap((block) => block.chips);
    const stateChip = chips.find((chip) => chip.edit?.path.join(".") === "triggers.4.to");
    const numberChip = chips.find((chip) => chip.edit?.path.join(".") === "triggers.0.below");
    expect(stateChip?.edit && isFixedState(stateChip.edit)).toBe(true);
    expect(numberChip?.edit && isFixedState(numberChip.edit)).toBe(false);
  });

  it("gives each editor HA's selector, none for rows and things", () => {
    const edit = (editor: unknown) => ({ path: ["x"], title: "x", editor }) as never;
    expect(selectorForEdit(edit({ type: "number", min: 0, max: 100, unit: "%" }))).toEqual({
      kind: "number",
      options: { mode: "box", min: 0, max: 100, unit_of_measurement: "%" },
    });
    expect(selectorForEdit(edit({ type: "choice", options: [] }))).toBeNull();
    expect(selectorForEdit(edit({ type: "entity" }))).toBeNull();
    expect(selectorForEdit(edit({ type: "duration" }))).toEqual({ kind: "duration", options: {} });
  });
});

describe("HA's words for the states of an ingredient (review finding R36-5)", () => {
  // A water sensor as an ingredient: its selector names the device class, like a made blueprint
  const wet: Recipe = {
    ...recipe,
    ingredients: [
      ingredient({
        key: "wet",
        name: "Wassersensor",
        selector: {
          kind: "entity",
          options: { filter: [{ domain: "binary_sensor", device_class: "moisture" }] },
        },
      }),
    ],
    flow: {
      mode: "single",
      triggers: [{ trigger: "state", entity_id: inputRef("wet"), to: "on" }],
      conditions: [],
      actions: [],
    },
  };
  const lookup: StateLookup = {
    words: {
      "binary_sensor.moisture": { on: "Nass", off: "Trocken" },
      "binary_sensor.door": { on: "Geöffnet", off: "Geschlossen" },
      binary_sensor: { on: "Ein", off: "Aus" },
    },
    attributes: {},
    placesOf: (entityId) => (entityId === "binary_sensor.haustuer" ? ["binary_sensor.door"] : []),
  };
  const stateText: StateText = ({ state, of }) =>
    (of ? stateWord({ state, of, lookup }) : null) ?? state;
  const shown = (of: Recipe, ingredientValue?: (key: string) => unknown): string[] => {
    const flow = recipeDisplayFlow({
      recipe: of,
      entityNames: {},
      texts,
      catalog: null,
      stateText,
      ingredientValue,
    });
    return [...flow.triggers, ...flow.conditions, ...flow.actions].flatMap((block) =>
      block.chips.map((chip) => chip.text),
    );
  };

  it("an empty ingredient reads the words of the device class its selector allows", () => {
    expect(shown(wet)).toContain("Nass");
    expect(shown(wet)).not.toContain("on");
  });

  it("the entity filled in wins over the selector", () => {
    expect(shown(wet, () => "binary_sensor.haustuer")).toContain("Geöffnet");
  });

  it("a selector with only a domain reads the domain's words", () => {
    const anyBinary = {
      ...wet,
      ingredients: [
        ingredient({
          key: "wet",
          selector: { kind: "entity", options: { domain: "binary_sensor" } },
        }),
      ],
    };
    expect(shown(anyBinary)).toContain("Ein");
  });

  it("knows the places of an ingredient, the device class before the domain", () => {
    expect(placesOfIngredient(wet.ingredients[0]!)).toEqual([
      ["binary_sensor.moisture", "binary_sensor"],
    ]);
  });
});

describe("countBlocks", () => {
  const block = (branches: { blocks: DisplayBlock[] }[] = []): DisplayBlock =>
    ({ branches }) as unknown as DisplayBlock;
  const flowOf = (parts: Record<"triggers" | "conditions" | "actions", DisplayBlock[]>) =>
    parts as unknown as Parameters<typeof countBlocks>[0];

  it("counts the steps of the three lists", () => {
    expect(
      countBlocks(flowOf({ triggers: [block()], conditions: [], actions: [block(), block()] })),
    ).toBe(3);
  });

  it("counts the steps inside branches too, at any depth", () => {
    const inner = block([{ blocks: [block(), block()] }]);
    const outer = block([{ blocks: [inner] }, { blocks: [block()] }]);

    expect(countBlocks(flowOf({ triggers: [], conditions: [], actions: [outer] }))).toBe(5);
  });

  it("is 0 for an empty flow", () => {
    expect(countBlocks(flowOf({ triggers: [], conditions: [], actions: [] }))).toBe(0);
  });
});
