import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { FlowCheckService } from "./flow-check.service";
import type { BlueprintRepository, NamesOptions } from "./repositories/blueprint.repository";
import { MAX_NAME_RENDERS, nameQuestions } from "./trigger-names";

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

/** The service on an HA that knows these names besides the variables given, or gives no answer. */
function setup(known: string[] | Error = []) {
  const asked = jest.fn<Promise<string[]>, [NamesOptions]>(({ names, variables }) =>
    known instanceof Error
      ? Promise.reject(known)
      : Promise.resolve(names.filter((name) => !known.includes(name) && !(name in variables))),
  );
  const repository = { unknownNames: asked } as unknown as BlueprintRepository;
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

  it("asks HA which names it knows; one that fails every time blocks, no answer blocks nothing", async () => {
    const flow = recipe([template("{{ limit > nobody_knows }}")]);
    const found = setup();
    expect(await found.service.nameCheck(flow)).toEqual({
      unknownName: { name: "nobody_knows", path: "triggers.0", kind: "template" },
      nameHints: [],
    });
    expect(found.asked).toHaveBeenCalledWith({ names: ["nobody_knows"], variables: { limit: 50 } });

    expect((await setup(["nobody_knows"]).service.nameCheck(flow)).unknownName).toBeNull();
    expect(await setup(new Error("gone")).service.nameCheck(flow)).toEqual({
      unknownName: null,
      nameHints: [],
    });
    const none = setup();
    await none.service.nameCheck(recipe([template("{{ limit > 3 }}")]));
    expect(none.asked).not.toHaveBeenCalled();
  });

  it("a name HA counts as empty, or one reached only in some states, is a hint (Fund 101)", async () => {
    const { service } = setup();
    const check = (text: string) => service.nameCheck(recipe([template(text)]));

    expect(await check("{{ is_state('input_boolean.x', 'on') and not vacation }}")).toEqual({
      unknownName: null,
      nameHints: [{ name: "vacation", path: "triggers.0", kind: "template", fails: false }],
    });
    expect(
      (await check("{{ is_state('input_boolean.x', 'on') and urlaub > 1 }}")).nameHints,
    ).toEqual([{ name: "urlaub", path: "triggers.0", kind: "template", fails: true }]);
    expect((await check("{{ urlaub == 'on' }}")).unknownName).toBeNull();
    expect((await check("{{ urlaub | float(0) > 1 }}")).unknownName).toMatchObject({
      name: "urlaub",
    });
    expect((await check("{% set urlaub = 2 %}{{ urlaub > 1 }}")).nameHints).toEqual([]);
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

describe("whether saving is allowed never depends on the home's state now (owner 21.12.2026)", () => {
  /** An HA with one switch: a render of the formula itself would answer differently per state. */
  function haWithSwitch(isOn: boolean) {
    const rendered: string[] = [];
    const repository = {
      unknownNames: ({ names, variables, ...rest }: NamesOptions & { template?: string }) => {
        if (rest.template) rendered.push(rest.template);
        return Promise.resolve(names.filter((name) => !(name in variables)));
      },
      renderError: ({ template }: { template: string }) => {
        rendered.push(template);
        return Promise.resolve(isOn ? "UndefinedError: 'vacation' is undefined" : null);
      },
    } as unknown as BlueprintRepository;
    return { service: new FlowCheckService(repository), rendered };
  }

  it.each([
    "{{ is_state('input_boolean.x', 'on') and not vacation }}",
    "{{ is_state('input_boolean.x', 'on') and vacation > 1 }}",
    "{{ states('sensor.t') | float(0) > vacation }}",
  ])("%s: the same answer with the switch off and on", async (formula) => {
    const flow = recipe([template(formula)]);
    const off = haWithSwitch(false);
    const on = haWithSwitch(true);

    expect(await off.service.nameCheck(flow)).toEqual(await on.service.nameCheck(flow));
    expect([...off.rendered, ...on.rendered]).toEqual([]);
  });
});
