import { UnprocessableEntityException } from "@nestjs/common";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import { BlueprintsService } from "../blueprints.service";
import { runCheck } from "../check/blueprint-check";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import { FlowCheckService } from "../flow-check.service";
import { HaBlueprintRepository } from "../repositories/ha-blueprint.repository";
import { OwnNamesService } from "./own-names.service";

const DOMAIN = "automation" as const;

/** The demo's HA, the check in-process (blueprints.service.spec.ts). */
function setup() {
  const ha = new DemoHaConnectionService(new FakeHa(createDemoHome()));
  const checker = new BlueprintCheckerService(({ request }) =>
    Promise.resolve(runCheck(JSON.parse(JSON.stringify(request)) as typeof request)),
  );
  const repository = new HaBlueprintRepository(ha);
  const blueprints = new BlueprintsService(repository, checker);
  const names = new OwnNamesService(checker, new FlowCheckService(repository));

  /** The demo's motion light as a new own blueprint, with one more trigger. */
  async function recipe(trigger?: object): Promise<Recipe> {
    const view = await blueprints.read({ domain: DOMAIN, path: "demo/light_on_motion.yaml" });
    if (!view.checked.isOk) throw new Error("demo blueprint refused");
    const flow = { ...view.checked.recipe.flow };
    if (trigger) flow.triggers = [...((flow.triggers as object[] | undefined) ?? []), trigger];
    return { ...view.checked.recipe, name: "Hall light", flow };
  }
  return { names, repository, recipe };
}

const reads = (formula: string) => ({ trigger: "template", value_template: `{{ ${formula} }}` });

beforeEach(() => {
  // Jest's realm: structuredClone makes objects the gate refuses (own-blueprints.service.spec.ts)
  jest
    .spyOn(globalThis, "structuredClone")
    .mockImplementation(<T>(value: T): T =>
      value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("OwnNamesService: a new own blueprint, before it is saved (0.17.3, Fund 86)", () => {
  it("names one that fails whatever the home's state, as saving would refuse it", async () => {
    const { names, recipe } = setup();

    const check = await names.names(await recipe(reads("nobody_knows > 1")));

    expect(check.unknownName).toEqual({
      name: "nobody_knows",
      path: "triggers.1",
      kind: "template",
    });
  });

  it("one that only counts as empty is a hint, never a refusal (Fund 101)", async () => {
    const { names, recipe } = setup();

    const check = await names.names(await recipe(reads("not holidays")));

    expect(check.unknownName).toBeNull();
    expect(check.nameHints).toEqual([
      { name: "holidays", path: "triggers.1", kind: "template", fails: false },
    ]);
  });

  it("says nothing of a recipe without such a name, nor when HA does not answer", async () => {
    const { names, repository, recipe } = setup();
    expect(await names.names(await recipe())).toEqual({ unknownName: null, nameHints: [] });

    jest.spyOn(repository, "unknownNames").mockRejectedValue(new HaTimeoutError("render_template"));
    const check = await names.names(await recipe(reads("nobody_knows > 1")));
    expect(check).toEqual({ unknownName: null, nameHints: [] });
  });

  it("checks the recipe in the worker first, like saving", async () => {
    const { names } = setup();

    await expect(names.names({ name: "no recipe" })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });
});
