import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { FlowCheckService } from "./flow-check.service";
import type { BlueprintRepository, RenderOptions } from "./repositories/blueprint.repository";
import { MAX_NAME_RENDERS, nameQuestions, unknownOf } from "./trigger-names";

const LIMIT = {
  key: "limit",
  name: "Grenze",
  description: "",
  selector: { kind: "number", options: {} },
  field: "number",
  role: "optional",
  default: 50,
  section: null,
  bridges: [{ variable: "limit", isTriggerVariable: true }],
} as const;

const recipe = (triggers: unknown[], more: Record<string, unknown> = {}): Recipe => ({
  ...emptyRecipe("automation"),
  ingredients: [{ ...LIMIT, bridges: [...LIMIT.bridges] }],
  flow: { triggers, actions: [], ...more },
});
const template = (text: string) => ({ trigger: "template", value_template: text });

/** The service on an HA whose strict render gives this error for every formula. */
function setup(answer: string | null | Error) {
  const asked = jest.fn<Promise<string | null>, [RenderOptions]>(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  );
  const repository = { renderError: asked } as unknown as BlueprintRepository;
  return { service: new FlowCheckService(repository), asked };
}

describe("names a trigger's formula reads that HA does not know there (0.17.3, Fund 86)", () => {
  it("asks only about formulas of template and numeric_state triggers that read other names", () => {
    const questions = nameQuestions(
      recipe(
        [
          template("{{ states('sensor.x') | float(0) > limit }}"),
          template("{{ states('sensor.x') | float(0) > nobody_knows + early }}"),
          { trigger: "numeric_state", value_template: "{{ state.state | float * factor }}" },
          { trigger: "mqtt", topic: "a", value_template: "{{ value_json.on }}" },
          template("{{ this.state == 'on' and trigger is defined }}"),
        ],
        { trigger_variables: { early: 1 } },
      ),
    );

    expect(questions.map(({ path, candidates }) => [path, candidates])).toEqual([
      ["triggers.1", ["nobody_knows"]],
      ["triggers.2", ["factor"]],
    ]);
    expect(questions[0]?.variables).toEqual({ early: null, limit: 50 });
  });

  it("takes HA's word only for a name the formula reads", () => {
    const [question] = nameQuestions(recipe([template("{{ 1 > nobody_knows }}")]));
    if (!question) throw new Error("no question");

    expect(unknownOf(question, "UndefinedError: 'nobody_knows' is undefined")).toEqual({
      name: "nobody_knows",
      path: "triggers.0",
      kind: "template",
    });
    expect(unknownOf(question, "UndefinedError: 'sensor' is undefined")).toBeNull();
    expect(unknownOf(question, "TypeError: '>' not supported")).toBeNull();
    expect(unknownOf(question, null)).toBeNull();
  });

  it("asks HA with the known names filled in; no answer blocks nothing", async () => {
    const flow = recipe([template("{{ limit > nobody_knows }}")]);
    const found = setup("UndefinedError: 'nobody_knows' is undefined");
    expect(await found.service.unknownName(flow)).toMatchObject({ name: "nobody_knows" });
    expect(found.asked).toHaveBeenCalledWith({
      template: "{{ limit > nobody_knows }}",
      variables: { limit: 50 },
    });

    expect(await setup(null).service.unknownName(flow)).toBeNull();
    expect(await setup(new Error("gone")).service.unknownName(flow)).toBeNull();
    const none = setup("UndefinedError: 'x' is undefined");
    expect(await none.service.unknownName(recipe([template("{{ limit > 3 }}")]))).toBeNull();
    expect(none.asked).not.toHaveBeenCalled();
  });

  it("skips a trigger HA does not set up: enabled false, or not known before an automation (Fund 100)", () => {
    const read = (enabled: unknown) =>
      nameQuestions(recipe([{ ...template("{{ nobody_knows > 1 }}"), enabled }])).length;

    expect(read(false)).toBe(0);
    expect(read("off")).toBe(0);
    expect(read(0)).toBe(0);
    // A formula or an ingredient: HA decides per automation; nothing is held back for it
    expect(read("{{ is_state('input_boolean.x', 'on') }}")).toBe(0);
    expect(read({ "!input": "on" })).toBe(0);
    expect(read(true)).toBe(1);
    expect(read("Yes")).toBe(1);
    expect(nameQuestions(recipe([template("{{ nobody_knows > 1 }}")]))).toHaveLength(1);
  });

  it("renders at most a few formulas of one blueprint", () => {
    const many = Array.from({ length: MAX_NAME_RENDERS + 5 }, () => template("{{ a > b }}"));
    expect(nameQuestions(recipe(many))).toHaveLength(MAX_NAME_RENDERS);
  });
});
