import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "../../core/blueprints/recipe/recipe";
import { asksOf, lostAsks } from "./own-asks";

function place(key: string, kind: string): Ingredient {
  return {
    key,
    name: key,
    description: "",
    selector: { kind, options: {} },
    field: "slot",
    role: INGREDIENT_ROLE.optional,
    default: [],
    section: null,
  };
}

/** "Heizung": a trigger with the ID `fenster_auf`, places "after", "check" and own triggers. */
function recipe(triggers: unknown[]): Recipe {
  return {
    formatVersion: 1,
    domain: "automation",
    name: "Heizung",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: [place("after", "action"), place("check", "condition"), place("own", "trigger")],
    sections: [],
    flow: { triggers, actions: [] },
  };
}

const now = recipe([{ trigger: "state", entity_id: "binary_sensor.fenster", id: "fenster_auf" }]);
const renamed = recipe([{ trigger: "state", entity_id: "binary_sensor.fenster", id: "offen" }]);

const asking = {
  after: [
    {
      choose: [
        {
          conditions: [{ condition: "trigger", id: "fenster_auf" }],
          sequence: [{ action: "climate.turn_off" }],
        },
      ],
    },
  ],
};

describe("asksOf", () => {
  it("finds an ID asked for deep in the own steps of a place", () => {
    expect(asksOf(now, asking)).toEqual([{ key: "after", ids: ["fenster_auf"] }]);
  });

  it("reads quoted IDs from a formula that reads trigger.id, and marks one that names none", () => {
    const input = {
      after: [{ if: "{{ trigger.id == 'fenster_auf' }}", then: [] }],
      check: [{ condition: "template", value_template: "{{ trigger.id | length > 0 }}" }],
    };

    expect(asksOf(now, input)).toEqual([
      { key: "after", ids: ["fenster_auf"] },
      { key: "check", ids: [], readsAny: true },
    ]);
  });

  it("leaves out a formula that reads another field of the trigger", () => {
    const input = { after: [{ if: "{{ trigger.to_state.state == 'on' }}", then: [] }] };

    expect(asksOf(now, input)).toEqual([]);
  });

  it("leaves out an ID a trigger of the automation's own places has", () => {
    const input = { ...asking, own: [{ trigger: "time", at: "08:00", id: "fenster_auf" }] };

    expect(asksOf(now, input)).toEqual([]);
  });

  it("stops at its limits for steps from outside", () => {
    let deep: unknown = { condition: "trigger", id: "fenster_auf" };
    for (let depth = 0; depth < 200; depth += 1) deep = { sequence: [deep] };

    expect(asksOf(now, { after: [deep] })).toEqual([]);
  });
});

describe("lostAsks", () => {
  it("names an ID the version so far has and the next one no longer has", () => {
    const asks = asksOf(now, asking);

    expect(lostAsks({ asks, now, next: renamed })).toEqual([
      { key: "after", ids: ["fenster_auf"] },
    ]);
  });

  it("says nothing while the next version keeps the ID, or for an ID no trigger had", () => {
    const asks = [{ key: "after", ids: ["fenster_auf", "never"] }];

    expect(lostAsks({ asks, now, next: now })).toEqual([]);
    expect(lostAsks({ asks: [{ key: "after", ids: ["never"] }], now, next: renamed })).toEqual([]);
  });
});
