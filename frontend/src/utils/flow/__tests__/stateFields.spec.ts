import { describe, expect, it } from "vitest";

import type {
  BlockChip,
  CatalogField,
  ChipEdit,
  DisplayBlock,
  EditorCatalog,
  Flow,
} from "@/types/editor";

import type { AttributeText, StateText } from "../stateWords";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  yes: "ja",
  no: "nein",
  locale: "de",
  titles: {},
  labels: { from: "von", to: "zu", not_to: "nicht zu", state: "ist", attribute: "Attribut" },
  choices: {},
  variants: {},
  behaviors: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
} as unknown as FlowTexts;

/** Marks what was asked for: the state, whose it is, and of which attribute. */
const stateText: StateText = ({ state, of }) =>
  `‹${state} ${[of?.entityIds, of?.domains?.map((domain) => `(${domain})`), of?.attribute].flat().filter(Boolean).join(" ")}›`;

const attributeText: AttributeText = ({ attribute, of }) =>
  `«${[attribute, ...of.entityIds].join(" ")}»`;

/** Has a word for one state, like the real one; the others stay as they are. */
const plain: StateText = ({ state }) => (state === "on" ? "Wort" : state);

const CLIMATE = { entity: [{ domain: ["climate"] }] };
const HIDDEN = ["unavailable", "unknown"];

function field(selector: CatalogField["selector"], required: boolean): CatalogField {
  return { name: "Feld", description: null, required, selector };
}

const severalModes = { state: { hide_states: HIDDEN, multiple: true } };
const oneMode = { state: { hide_states: HIDDEN, multiple: false } };
const fanMode = { state: { attribute: "fan_mode", multiple: false } };
const modeList = { state: { attribute: "available_modes", multiple: true } };

const catalog = {
  triggers: {
    "climate.hvac_mode_changed": {
      name: "Modus geändert",
      fields: { hvac_mode: field(severalModes, true) },
      target: CLIMATE,
    },
  },
  conditions: {},
  actions: {
    "climate.set_hvac_mode": {
      name: "Modus einstellen",
      fields: { hvac_mode: field(oneMode, false) },
      target: CLIMATE,
    },
    "climate.set_fan_mode": {
      name: "Lüfterstufe einstellen",
      fields: { fan_mode: field(fanMode, true) },
      target: CLIMATE,
    },
  },
} as unknown as EditorCatalog;

function display(
  config: Record<string, unknown>,
  known: EditorCatalog = catalog,
  words: StateText = stateText,
) {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: known, texts, stateText: words, attributeText });
}

function only(blocks: DisplayBlock[]): DisplayBlock {
  const [block] = blocks;
  if (!block) throw new Error("no block");

  return block;
}

type Config = Record<string, unknown>;
const trigger = (raw: Config) => only(display({ triggers: [raw] }).triggers);
const condition = (raw: Config) => only(display({ conditions: [raw] }).conditions);
const action = (raw: Config) => only(display({ actions: [raw] }).actions);

/** What the chips of a block say, after the entity. */
function shown(from: BlockChip[] | DisplayBlock[]): string[] {
  const chips = from.flatMap((item) => ("chips" in item ? item.chips : [item]));

  return chips.map(({ label, text }) => (label ? `${label}: ${text}` : text)).slice(1);
}

function editOf(block: DisplayBlock, name: string): ChipEdit {
  const edits = [...block.chips.map((chip) => chip.edit), ...block.addable];
  const found = edits.find((edit) => edit?.path.slice(-1)[0] === name);
  if (!found) throw new Error("nothing to edit at " + name);

  return found;
}

describe("states of a state block", () => {
  const SUN = { trigger: "state", entity_id: "sun.sun" };

  it("are shown in words, one or several, also 'not to' and in a condition", () => {
    expect(shown(trigger({ ...SUN, to: "below_horizon" }).chips)).toEqual([
      "zu: ‹below_horizon sun.sun›",
    ]);
    expect(shown(trigger({ ...SUN, from: ["a", "b"], not_to: ["c"] }).chips)).toEqual([
      "von: ‹a sun.sun›, ‹b sun.sun›",
      "nicht zu: ‹c sun.sun›",
    ]);
    expect(
      shown(
        condition({ condition: "state", entity_id: ["light.a", "light.b"], state: "on" }).chips,
      ),
    ).toEqual(["ist: ‹on light.a light.b›"]);
  });

  it("belong to the attribute where there is one", () => {
    const block = trigger({ ...SUN, attribute: "rising", to: true });

    expect(shown(block.chips)).toEqual(["Attribut: «rising sun.sun»", "zu: ‹true sun.sun rising›"]);
    expect(editOf(block, "to").editor).toEqual({
      type: "values",
      stateOf: { entityIds: ["sun.sun"], attribute: "rising" },
    });
  });

  it("that are no text and have no word read like other values: yes, no, numbers", () => {
    const shownAs = (to: unknown) =>
      shown(display({ triggers: [{ ...SUN, attribute: "rising", to }] }, catalog, plain).triggers);

    expect(shownAs(true)[1]).toBe("zu: ja");
    expect(shownAs([false, "x"])[1]).toBe("zu: nein, x");
    expect(shownAs(21.5)[1]).toBe("zu: 21,5");
    expect(shownAs("21.5")[1]).toBe("zu: 21.5");
    expect(shownAs(["on"])[1]).toBe("zu: Wort");
  });

  it("that are none keep their own text", () => {
    expect(shown(trigger({ ...SUN, to: null }).chips)).toEqual(["zu: beliebiger Zustand"]);
    expect(shown(trigger({ ...SUN, to: "{{ x }}" }).chips)).toEqual(["zu: {{ x }}"]);
    // Not to be changed here, but still no raw text
    expect(shown(trigger({ ...SUN, to: [{ a: 1 }] }).chips)).toEqual(["zu: (a: 1)"]);
  });
});

describe("attributes", () => {
  const limit = { trigger: "numeric_state", entity_id: ["light.a", "light.b"], above: 5 };

  it("are shown by HA's name, also of a limit and of several entities", () => {
    expect(shown(trigger({ ...limit, attribute: "brightness" }).chips)[0]).toBe(
      "Attribut: «brightness light.a light.b»",
    );
    expect(shown(trigger({ ...limit, attribute: "{{ x }}" }).chips)[0]).toBe("Attribut: {{ x }}");
  });

  it("are chosen from those the entities have, without those HA leaves out", () => {
    const editorOf = (block: DisplayBlock) => {
      const { editor } = editOf(block, "attribute");
      return editor.type === "values" ? editor : null;
    };
    const ofTrigger = editorOf(trigger({ ...limit, attribute: "brightness" }));
    const ofState = editorOf(trigger({ trigger: "state", entity_id: "light.a" }));
    const ofCondition = editorOf(
      condition({ condition: "state", entity_id: "light.a", state: "on", attribute: "effect" }),
    );

    expect(ofTrigger).toMatchObject({
      attributeOf: { entityIds: ["light.a", "light.b"] },
      isSingle: true,
    });
    expect(ofTrigger?.attributeOf?.hidden).toEqual(expect.arrayContaining(["effect", "icon"]));
    expect(ofState?.attributeOf?.hidden).toContain("min");
    expect(ofState?.attributeOf?.hidden).not.toContain("effect");
    expect(ofCondition?.attributeOf?.hidden).not.toContain("min");
    expect(editOf(trigger({ ...limit, attribute: "{{ x }}" }), "attribute").editor).toEqual({
      type: "template",
    });
  });

  it("that are no text stay as they are", () => {
    const block = trigger({ ...limit, attribute: ["a", "b"] });

    expect(shown(block.chips)[0]).toBe("Attribut: a, b");
    expect(block.chips[1]?.edit).toBeUndefined();
  });
});

describe("fields HA describes as a state", () => {
  const changed = (hvac_mode: unknown, target: Config = { entity_id: "climate.bad" }) =>
    trigger({ trigger: "climate.hvac_mode_changed", target, options: { hvac_mode } });

  it("are shown in words and edited as one or several", () => {
    for (const value of ["heat", ["heat"], ["heat", "cool"]]) {
      const block = changed(value);
      const words = [value].flat().map((mode) => `‹${mode} climate.bad (climate)›`);

      expect(shown(block.chips)).toEqual([`Feld: ${words.join(", ")}`]);
      expect(editOf(block, "hvac_mode")).toMatchObject({
        value,
        editor: {
          type: "values",
          stateOf: { entityIds: ["climate.bad"], domains: ["climate"] },
          hiddenStates: HIDDEN,
          isSingle: false,
          isOwnOnly: false,
        },
      });
    }
  });

  it("hold exactly one where HA takes no more, and only what the device has in an action", () => {
    const set = (hvac_mode: unknown) =>
      action({
        action: "climate.set_hvac_mode",
        target: { entity_id: ["climate.bad", "climate.flur"] },
        data: { hvac_mode },
      });

    expect(editOf(set("heat"), "hvac_mode").editor).toMatchObject({
      type: "values",
      stateOf: { entityIds: ["climate.bad", "climate.flur"] },
      isSingle: true,
      isOwnOnly: true,
    });
    // A list where HA takes one stays a list
    expect(editOf(set(["heat"]), "hvac_mode").editor).toMatchObject({ isSingle: false });
    expect(editOf(set("{{ x }}"), "hvac_mode").editor).toEqual({ type: "template" });
    expect(set([{ a: 1 }]).chips[1]?.edit).toBeUndefined();
    expect(set({ a: 1 }).chips[1]?.edit).toBeUndefined();
  });

  it("are the values of an attribute where HA says so", () => {
    const block = action({
      action: "climate.set_fan_mode",
      target: { entity_id: "climate.bad" },
      data: { fan_mode: "high" },
    });

    expect(shown(block.chips)).toEqual(["Feld: ‹high climate.bad (climate) fan_mode›"]);
    expect(editOf(block, "fan_mode").editor).toMatchObject({
      stateOf: { entityIds: ["climate.bad"], domains: ["climate"], attribute: "fan_mode" },
    });
  });

  it("know the attribute by its value where HA names the list", () => {
    const isMode = { name: "Modus ist", fields: { mode: field(modeList, true) }, target: null };
    const known = { ...catalog, conditions: { "humidifier.is_mode": isMode } } as never;
    const raw = {
      condition: "humidifier.is_mode",
      target: { entity_id: "humidifier.a" },
      options: { mode: ["eco"] },
    };
    const block = only(display({ conditions: [raw] }, known).conditions);

    expect(shown(block.chips)).toEqual(["Feld: ‹eco humidifier.a mode›"]);
  });

  it("go by the kinds of entities where a whole area is meant", () => {
    const block = changed(["heat"], { area_id: "bad" });

    expect(shown(block.chips)).toEqual(["Feld: ‹heat (climate)›"]);
  });

  it("know the entity of old configs, which have it beside the target", () => {
    const of = (raw: Config) => {
      const { editor } = editOf(action({ action: "climate.set_hvac_mode", ...raw }), "hvac_mode");
      return editor.type === "values" ? editor.stateOf?.entityIds : null;
    };

    expect(of({ entity_id: "climate.bad", data: { hvac_mode: "heat" } })).toEqual(["climate.bad"]);
    expect(of({ data: { entity_id: "climate.bad", hvac_mode: "heat" } })).toEqual(["climate.bad"]);
  });

  it("are the same while they are not set", () => {
    const missing = trigger({ trigger: "climate.hvac_mode_changed" });
    const addable = action({ action: "climate.set_hvac_mode", target: { entity_id: "climate.a" } });

    expect(editOf(missing, "hvac_mode").editor).toMatchObject({
      type: "values",
      stateOf: { entityIds: [], domains: ["climate"] },
      isSingle: false,
    });
    expect(editOf(addable, "hvac_mode").editor).toMatchObject({
      type: "values",
      stateOf: { entityIds: ["climate.a"] },
      isSingle: true,
    });
  });
});
