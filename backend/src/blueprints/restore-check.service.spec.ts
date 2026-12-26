import type { Recipe } from "../core/blueprints/recipe/recipe";
import { VersionRestoreGuard } from "../versions/restore-guard";
import type { BlueprintsService } from "./blueprints.service";
import { BlueprintRestoreCheckService } from "./restore-check.service";

/** A blueprint whose template trigger reads the ingredient "Limit". */
const RECIPE: Recipe = {
  formatVersion: 1,
  domain: "automation",
  name: "Heizung",
  description: "",
  author: "",
  sourceUrl: "",
  minVersion: "",
  ingredients: [
    {
      key: "limit",
      name: "Limit",
      description: "",
      selector: { kind: "number", options: {} },
      field: "number",
      role: "optional",
      default: 50,
      section: null,
      bridges: [{ variable: "limit_value", isTriggerVariable: true }],
    },
  ],
  sections: [],
  flow: {
    triggers: [{ trigger: "template", value_template: "{{ limit_value > 3 }}" }],
    actions: [],
  },
};

const HELPER = "{{ states('input_number.limit') | float(0) }}";
const flowWith = (input: Record<string, unknown>, rest: Record<string, unknown> = {}) => ({
  id: "1700",
  alias: "Heizung Bad",
  use_blueprint: { path: "x/heat.yaml", input },
  ...rest,
});

function setup(
  read: () => Promise<unknown> = () => Promise.resolve({ checked: { isOk: true, recipe: RECIPE } }),
) {
  const guard = new VersionRestoreGuard();
  const blueprints = { read: jest.fn(read) };
  const service = new BlueprintRestoreCheckService(
    guard,
    blueprints as unknown as BlueprintsService,
  );
  service.onModuleInit();
  return { guard, blueprints };
}

describe("bringing an old config back to a blueprint a trigger reads (0.17.3, Fund 80)", () => {
  it("holds back a version whose value is a helper there, naming the ingredient", async () => {
    const { guard, blueprints } = setup();

    await expect(
      guard.check({ kind: "automation", config: flowWith({ limit: HELPER }) }),
    ).rejects.toMatchObject({
      status: 422,
      response: { message: "BLUEPRINT_VALUE_FIXED_ONLY", params: { name: "Limit" } },
    });
    expect(blueprints.read).toHaveBeenCalledWith({ domain: "automation", path: "x/heat.yaml" });
  });

  it("holds back a run setting HA does not take", async () => {
    const { guard } = setup();

    await expect(
      guard.check({ kind: "automation", config: flowWith({ limit: 21 }, { mode: "queue" }) }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_RUN_MODE_INVALID" } });
    // What the trash says after bringing it back anyway (Fund 80, owner 21.12.2026)
    const refusal = await guard.refusalOf({
      kind: "automation",
      config: flowWith({ limit: 21 }, { mode: "queue" }),
    });
    expect(refusal?.why).toMatchObject({ kind: "runSetting", setting: "mode", value: "queue" });
    expect(refusal?.isRefusedByHa).toBe(true);
  });

  it("lets a fixed value, a default and an own trigger_variables key through", async () => {
    const { guard } = setup();

    await expect(
      guard.check({ kind: "automation", config: flowWith({ limit: 21 }) }),
    ).resolves.toBeUndefined();
    await expect(
      guard.check({ kind: "automation", config: flowWith({}) }),
    ).resolves.toBeUndefined();
    await expect(
      guard.check({
        kind: "automation",
        config: flowWith({ limit: HELPER }, { trigger_variables: { limit_value: 5 } }),
      }),
    ).resolves.toBeUndefined();
  });

  it("leaves flows without a blueprint, scenes and unreadable blueprints to HA", async () => {
    const { guard, blueprints } = setup(() => Promise.reject(new Error("gone")));

    await expect(
      guard.check({ kind: "automation", config: { id: "1", triggers: [] } }),
    ).resolves.toBeUndefined();
    await expect(
      guard.check({ kind: "scene", config: flowWith({ limit: HELPER }) }),
    ).resolves.toBeUndefined();
    expect(blueprints.read).not.toHaveBeenCalled();

    await expect(
      guard.check({ kind: "automation", config: flowWith({ limit: HELPER }) }),
    ).resolves.toBeUndefined();
    expect(blueprints.read).toHaveBeenCalledTimes(1);
  });
});
