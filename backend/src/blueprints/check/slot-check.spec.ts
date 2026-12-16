import { makeSlot } from "../../core/blueprints/recipe/ownEdit";
import { blueprintTree, type Recipe } from "../../core/blueprints/recipe/recipe";
import { sharedText } from "../../core/blueprints/recipe/share";
import { checkBlueprintText, checkRecipe, isSameTree } from "./blueprint-check";

/**
 * A place for own steps (0.17-Fund 15) in an own blueprint: the server checks the recipe again in
 * the worker (scene B), so the place, empty or with the steps as its default, must pass the same
 * gate as a file from outside and be written with HA's own fields only.
 */
const TEXT = `blueprint:
  name: Taste
  domain: automation
  input:
    remote:
      name: Fernbedienung
      selector:
        entity:
          domain: event
triggers:
  - trigger: state
    entity_id: !input remote
actions:
  - if:
      - condition: template
        value_template: "{{ trigger.to_state.attributes.event_type == '1_short_release' }}"
    then:
      - action: script.licht_hell
      - action: light.turn_off
        target:
          entity_id: light.desk
`;

function recipeOf(text: string): Recipe {
  const checked = checkBlueprintText(text);
  if (!checked.isOk) throw new Error(JSON.stringify(checked.problems));
  return checked.recipe;
}

function withPlace(keepSteps: boolean): Recipe {
  const change = makeSlot(recipeOf(TEXT), {
    listPath: "actions.0.then",
    from: 0,
    count: 2,
    name: "Taste 1 kurz",
    keepSteps,
  });
  if (!change.isOk) throw new Error(change.problem);
  return change.recipe;
}

beforeEach(() => {
  // Jest runs the code in its own realm; structuredClone makes objects of the outer one, which the
  // gate refuses as no plain objects. In the worker both are one realm.
  jest
    .spyOn(globalThis, "structuredClone")
    .mockImplementation(<T>(value: T): T =>
      value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("a place for own steps passes the server's check (0.17-Fund 15)", () => {
  it.each([
    ["empty", false],
    ["with the steps as its default", true],
  ])("%s", (_name, keepSteps) => {
    const recipe = withPlace(keepSteps);
    const checked = checkRecipe(recipe);
    if (!checked.isOk) throw new Error(JSON.stringify(checked.problems));

    expect(isSameTree(blueprintTree(checked.recipe), blueprintTree(recipe))).toBe(true);
    // Only HA's own fields: a step that runs the input, an action selector, the default
    expect(checked.yaml).toContain("- sequence: !input taste_1_kurz");
    expect(checked.yaml).toMatch(/taste_1_kurz:\n\s+name: Taste 1 kurz\n/);
    expect(checked.yaml).toContain("action: {}");
    expect(checked.yaml).not.toMatch(/homeace/i);
    if (keepSteps) expect(checked.yaml).toContain("- action: script.licht_hell");
    else expect(checked.yaml).toContain("default: []");
  });

  it("comes back the same when shared and fetched again", () => {
    const recipe = withPlace(true);
    const back = checkBlueprintText(sharedText(recipe));
    if (!back.isOk) throw new Error(JSON.stringify(back.problems));
    expect(isSameTree(blueprintTree(back.recipe), blueprintTree(recipe))).toBe(true);
  });
});
