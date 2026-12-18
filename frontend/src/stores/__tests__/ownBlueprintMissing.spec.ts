import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef, valueAt } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { isMissingIn } from "@/utils/blueprints/followPlaces";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/** An own blueprint: wait, then the hall lamp at a brightness the user must give (no default). */
const saved = (): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall",
  ingredients: [
    {
      key: "helligkeit",
      name: "Helligkeit",
      description: "",
      selector: { kind: "number", options: {} },
      field: FIELD_KIND.number,
      role: INGREDIENT_ROLE.required,
      section: null,
    },
  ],
  flow: {
    triggers: [{ trigger: "event", event_type: "button" }],
    conditions: [],
    actions: [
      { delay: "00:00:05" },
      {
        action: "light.turn_on",
        target: { entity_id: "light.flur" },
        data: { brightness_pct: inputRef("helligkeit") },
      },
    ],
  },
});

const target = { domain: "automation", path: "homeace/hall.yaml" } as const;

function fixedWithoutValue() {
  const own = useOwnBlueprintStore();
  const draft = own.draftFor(target, saved());
  own.setMode(draft, { key: "helligkeit" }, PLACE_MODE.fixed);
  expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
  return { own, draft };
}

const brightnessAt = (index: number): FixedPlace => ({
  path: `actions.${index}.data.brightness_pct`,
  blockId: `actions.${index}`,
  title: "Brightness",
  text: "",
  icon: "mdi-brightness-6",
  edit: { path: ["actions", index, "data", "brightness_pct"], title: "Brightness" } as never,
  selector: { kind: "number", options: {} },
});

describe("a fixed value still missing stays missing (review 16.12., finding 2)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("another step moved: the missing value moves with its step and saving stays locked", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 0, to: 1 });

    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);
    expect(valueAt(draft.recipe.flow, "actions.0.data.brightness_pct")).toBeNull();
  });

  it("another step deleted or added: still missing, at its new place", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });
    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);

    own.changeFlow(draft, { type: "insert", listPath: ["actions"], item: { delay: "00:00:01" } });
    expect(draft.missing).toEqual(["actions.0.data.brightness_pct"]);
  });

  it("its own step deleted: nothing is missing any more", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 1 });

    expect(draft.missing).toEqual([]);
  });

  it("its step duplicated: both copies miss the value", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, { type: "duplicate", listPath: ["actions"], index: 1 });

    expect([...draft.missing].sort()).toEqual([
      "actions.1.data.brightness_pct",
      "actions.2.data.brightness_pct",
    ]);
  });

  it("a value typed in ends it; an empty one does not", () => {
    const { own, draft } = fixedWithoutValue();
    const path = ["actions", 1, "data", "brightness_pct"];

    own.changeFlow(draft, { type: "set", path, value: "" });
    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);

    own.changeFlow(draft, { type: "set", path, value: 40 });
    expect(draft.missing).toEqual([]);
  });

  it("a place for own steps made before it: still missing, the values stay as they were", () => {
    const { own, draft } = fixedWithoutValue();

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 0,
      count: 1,
      name: "Vorher",
      keepSteps: true,
    });

    expect(made?.key).toBe("vorher");
    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
    expect(draft.recipe.ingredients.at(-1)?.default).toEqual([{ delay: "00:00:05" }]);
    expect(JSON.stringify(draft.recipe)).not.toContain("homeace-follow");
  });

  it("its own step as the default of a place: refused, the value stays missing (counter-review G2)", () => {
    const { own, draft } = fixedWithoutValue();
    const flowBefore = JSON.stringify(draft.recipe);

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 1,
      count: 1,
      name: "Licht",
      keepSteps: true,
    });

    expect(made).toBeNull();
    expect(JSON.stringify(draft.recipe)).toBe(flowBefore);
    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
  });

  it("its own step as an empty place: the step leaves the blueprint, nothing is missing", () => {
    const { own, draft } = fixedWithoutValue();

    const made = own.makeSlotAt(draft, {
      listPath: ["actions"],
      from: 1,
      count: 1,
      name: "Licht",
      keepSteps: false,
    });

    expect(made?.key).toBe("licht");
    expect(draft.missing).toEqual([]);
    expect(JSON.stringify(draft.recipe)).not.toContain("brightness_pct");
  });

  it("isMissingIn knows the steps of a list, not those beside or below another list", () => {
    const missing = ["actions.1.data.brightness_pct", "actions.3.then.0.data.x"];

    expect(isMissingIn(missing, { listPath: ["actions"], from: 1, count: 1 })).toBe(true);
    expect(isMissingIn(missing, { listPath: ["actions"], from: 0, count: 1 })).toBe(false);
    expect(isMissingIn(missing, { listPath: ["actions"], from: 2, count: 2 })).toBe(true);
    expect(isMissingIn(missing, { listPath: ["actions", 3, "then"], from: 1, count: 1 })).toBe(
      false,
    );
    expect(isMissingIn(missing, { listPath: ["action"], from: 0, count: 9 })).toBe(false);
  });

  it("the fixed ingredient comes back at its moved place with its key and name", () => {
    const { own, draft } = fixedWithoutValue();
    own.changeFlow(draft, { type: "remove", listPath: ["actions"], index: 0 });

    const key = own.setMode(draft, { fixed: brightnessAt(0) }, PLACE_MODE.required);

    expect(key).toBe("helligkeit");
    expect(draft.recipe.ingredients.find((item) => item.key === key)?.name).toBe("Helligkeit");
    expect(draft.missing).toEqual([]);
  });
});

describe("a branch taken out takes its missing values along (0.17.0, Fund 39)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  /** The lamp step of `saved()` in "Sonst" of an "Auswählen" or in its second option. */
  const inChoose = (where: "default" | "option"): Recipe => {
    const recipe = saved();
    const [wait, lamp] = recipe.flow.actions as unknown[];
    const first = { conditions: [], sequence: [wait] };
    recipe.flow.actions = [
      where === "default"
        ? { choose: [first], default: [lamp] }
        : { choose: [first, { conditions: [], sequence: [lamp] }] },
    ];
    return recipe;
  };

  it("„Sonst“ removed: its step's missing value is no longer missing, saving is free", () => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor(target, inChoose("default"));
    own.setMode(draft, { key: "helligkeit" }, PLACE_MODE.fixed);
    expect(draft.missing).toEqual(["actions.0.default.0.data.brightness_pct"]);

    own.changeFlow(draft, { type: "set", path: ["actions", 0, "default"], value: undefined });

    expect(draft.missing).toEqual([]);
    expect(JSON.stringify(draft.recipe.flow)).not.toContain("default");
  });

  it("an option removed: the same", () => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor(target, inChoose("option"));
    own.setMode(draft, { key: "helligkeit" }, PLACE_MODE.fixed);
    expect(draft.missing).toEqual(["actions.0.choose.1.sequence.0.data.brightness_pct"]);

    own.changeFlow(draft, { type: "remove", listPath: ["actions", 0, "choose"], index: 1 });

    expect(draft.missing).toEqual([]);
  });

  it("a value cleared stays missing: only what stood inside a removed part goes", () => {
    const { own, draft } = fixedWithoutValue();

    own.changeFlow(draft, {
      type: "set",
      path: ["actions", 1, "data", "brightness_pct"],
      value: undefined,
    });

    expect(draft.missing).toEqual(["actions.1.data.brightness_pct"]);
  });
});

describe("an ingredient for `enabled` made fixed (0.17.0, review of Session 110, finding 4)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const withParty = (): Recipe => ({
    ...saved(),
    ingredients: [
      {
        key: "party",
        name: "Party",
        description: "",
        selector: { kind: "boolean", options: {} },
        field: FIELD_KIND.boolean,
        role: INGREDIENT_ROLE.optional,
        section: null,
        default: true,
      },
    ],
    flow: {
      ...saved().flow,
      actions: [{ delay: "00:00:05" }, { delay: "00:00:06", enabled: inputRef("party") }],
    },
  });

  // Nothing in the flow could ask for the value: the save stayed locked unseen (Session 111, finding 3)
  it("without a value the step is on, and nothing is missing", () => {
    const own = useOwnBlueprintStore();
    const recipe = withParty();
    const [party] = recipe.ingredients;
    if (!party) throw new Error("no ingredient");
    const required = { ...party, role: INGREDIENT_ROLE.required, default: undefined };
    const draft = own.draftFor(target, { ...recipe, ingredients: [required] });

    own.setMode(draft, { key: "party" }, PLACE_MODE.fixed);

    expect(valueAt(draft.recipe.flow, "actions.1.enabled")).toBe(true);
    expect(draft.missing).toEqual([]);
  });

  // A field an action calls `enabled` has a chip that asks for it (Session 114, finding 1)
  it("a field of that name still waits for its value", () => {
    const own = useOwnBlueprintStore();
    const recipe = withParty();
    const [party] = recipe.ingredients;
    if (!party) throw new Error("no ingredient");
    const required = { ...party, role: INGREDIENT_ROLE.required, default: undefined };
    const actions = [{ action: "script.party", data: { enabled: inputRef("party") } }];
    const flow = { ...recipe.flow, actions };
    const draft = own.draftFor(target, { ...recipe, flow, ingredients: [required] });

    own.setMode(draft, { key: "party" }, PLACE_MODE.fixed);

    expect(valueAt(draft.recipe.flow, "actions.0.data.enabled")).toBeNull();
    expect(draft.missing).toEqual(["actions.0.data.enabled"]);
  });

  it("„Deaktivieren“ switches the step off, and moving it does not lose that", () => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor(target, withParty());
    own.setMode(draft, { key: "party" }, PLACE_MODE.fixed);
    expect(valueAt(draft.recipe.flow, "actions.1.enabled")).toBe(true);

    own.changeFlow(draft, { type: "toggle", listPath: ["actions"], index: 1 });
    expect(valueAt(draft.recipe.flow, "actions.1.enabled")).toBe(false);

    own.changeFlow(draft, { type: "move", listPath: ["actions"], from: 1, to: 0 });
    expect(draft.recipe.flow.actions).toEqual([
      { delay: "00:00:06", enabled: false },
      { delay: "00:00:05" },
    ]);
  });
});
