import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "../../core/blueprints/recipe/recipe";
import { cleanValues } from "../blueprint-values";
import type { OwnHistory } from "./own-history";
import { isSavedAlready, planFor } from "./own-plan";

function ingredient(key: string, extra: Partial<Ingredient> = {}): Ingredient {
  return {
    key,
    name: key,
    description: "",
    selector: { kind: "entity", options: {} },
    field: "thing",
    role: INGREDIENT_ROLE.required,
    section: null,
    ...extra,
  };
}

const recipe: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Cover",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  ingredients: [
    ingredient("cover"),
    ingredient("shading", {
      selector: { kind: "boolean", options: {} },
      field: "boolean",
      role: INGREDIENT_ROLE.optional,
      default: false,
    }),
    ingredient("sun_sensor", { visible: { field: "shading", value: true } }),
  ],
  sections: [],
  flow: {},
};

describe("planFor", () => {
  it("does not count a required ingredient HA hides by visible as missing", () => {
    expect(planFor(recipe, { cover: "cover.living" })).toEqual({ missing: [], unused: [] });
  });

  it("counts it once it shows", () => {
    expect(planFor(recipe, { cover: "cover.living", shading: true })).toEqual({
      missing: ["sun_sensor"],
      unused: [],
    });
  });

  it("counts {} as missing, like saving drops it (R1-F4)", () => {
    const values = { cover: {} };
    const saved = cleanValues({ values, keys: ["cover", "shading", "sun_sensor"] });

    expect(planFor(recipe, values)).toEqual({ missing: ["cover"], unused: [] });
    expect(saved).toEqual({ isOk: true, values: {} });
  });

  it("takes a target with only a label or a floor over, not one that names nothing", () => {
    const lights = ingredient("lights", { selector: { kind: "target", options: {} } });
    const next: Recipe = { ...recipe, ingredients: [lights] };

    expect(planFor(next, { lights: { label_id: "deko" } }).missing).toEqual([]);
    expect(planFor(next, { lights: { floor_id: ["ground"] } }).missing).toEqual([]);
    expect(planFor(next, { lights: { entity_id: [] } }).missing).toEqual(["lights"]);
  });
});

describe("isSavedAlready", () => {
  const HASH = "hash-as-written";
  const main = { outside: null, hash: HASH, isUnreadable: false };
  const withFlow = (flow: Recipe["flow"]): Recipe => ({ ...recipe, flow });
  const historyOf = (saved: Recipe): OwnHistory => ({
    domain: "automation",
    path: "homeace/cover.yaml",
    versions: [{ number: 1, at: "2026-12-23T04:00:00.000Z", note: "", recipe: saved }],
    fileHash: HASH,
  });
  const isSaved = (saved: Recipe, asked: Recipe) =>
    isSavedAlready({ history: historyOf(saved), main, stayOn: [], recipe: asked, note: "" });

  it("knows the recipe the history file gives back as the one just saved", () => {
    const asked = withFlow({ variables: { step: 5, doubled: "{{ step * 2 }}" }, actions: [] });
    const stored = JSON.parse(JSON.stringify(asked)) as Recipe;

    expect(isSaved(stored, asked)).toBe(true);
  });

  it("takes variables in another order as a change: a later one reads an earlier one", () => {
    const saved = withFlow({ variables: { step: 5, doubled: "{{ step * 2 }}" } });
    const asked = withFlow({ variables: { doubled: "{{ step * 2 }}", step: 5 } });

    expect(isSaved(saved, asked)).toBe(false);
  });

  it("takes a script's fields in another order as a change: HA shows them in that order", () => {
    const room = { selector: { area: {} } };
    const level = { selector: { number: {} } };
    const saved = withFlow({ fields: { room, level }, sequence: [] });
    const asked = withFlow({ fields: { level, room }, sequence: [] });

    expect(isSaved(saved, asked)).toBe(false);
  });
});
