import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { HaCommandError } from "../../ha/ha-command.error";
import { createDemoHome } from "../demo-home";
import {
  blueprintFlowError,
  blueprintUsers,
  deleteBlueprint,
  filledIn,
  isBlueprintSearch,
  listBlueprints,
  saveBlueprint,
  substituteBlueprint,
} from "./blueprints";
import { seedBlueprints } from "./blueprint-seed";
import { createData, type FakeHaData } from "./data";

const EVENING_LIGHT = "homeace/evening_light.yaml";

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof HaCommandError ? error.code : "other";
  }
  return undefined;
}

function setup(): FakeHaData {
  return createData(createDemoHome());
}

/** "automation.evening" is made from the evening light blueprint. */
function useIt(ha: FakeHaData): void {
  ha.flowConfigs.get("automation")?.set("k1", { use_blueprint: { path: EVENING_LIGHT } });
  ha.registry.set("automation.evening", {
    entity_id: "automation.evening",
    unique_id: "k1",
    platform: "automation",
  } as HaEntityRegistryEntry);
}

const NEW_YAML = `blueprint:
  name: New one
  domain: automation
  input: {}
triggers: []
actions: []
`;

describe("demo blueprints (fake HA)", () => {
  it("reads the demo's files into both domains", () => {
    const files = seedBlueprints();

    expect(files.get("automation")?.has(EVENING_LIGHT)).toBe(true);
    expect(files.get("script")?.has("demo/ask_and_act.yaml")).toBe(true);
  });

  describe("blueprint/list", () => {
    it("gives the header of every file by path", () => {
      const list = listBlueprints({ ha: setup(), payload: { domain: "automation" } }) as Record<
        string,
        { metadata: { name: string } }
      >;

      expect(list[EVENING_LIGHT]?.metadata.name).toBe("Evening light");
    });

    it("refuses an unknown domain", () => {
      expect(codeOf(() => listBlueprints({ ha: setup(), payload: { domain: "scene" } }))).toBe(
        "unknown_error",
      );
    });
  });

  describe("blueprint/substitute", () => {
    it("fills the body with the values", () => {
      const result = substituteBlueprint({
        ha: setup(),
        payload: {
          domain: "automation",
          path: EVENING_LIGHT,
          input: { light: { entity_id: "light.kitchen" } },
        },
      }) as { substituted_config: Record<string, unknown> };

      expect(result.substituted_config).toHaveProperty("actions");
    });

    it("says which input is missing, like HA", () => {
      expect(
        codeOf(() =>
          substituteBlueprint({
            ha: setup(),
            payload: { domain: "automation", path: EVENING_LIGHT, input: {} },
          }),
        ),
      ).toBe("unknown_error");
    });

    it("refuses a file that is not there", () => {
      expect(
        codeOf(() =>
          substituteBlueprint({
            ha: setup(),
            payload: { domain: "automation", path: "gone.yaml" },
          }),
        ),
      ).toBe("unknown_error");
    });
  });

  describe("blueprint/save", () => {
    it("adds .yaml to a path without it and says nothing was overridden", () => {
      const ha = setup();

      const answer = saveBlueprint({
        ha,
        payload: { domain: "automation", path: "demo/new_one", yaml: NEW_YAML },
      });

      expect(answer).toEqual({ overrides_existing: false });
      expect(ha.blueprints.get("automation")?.has("demo/new_one.yaml")).toBe(true);
    });

    it("keeps the source link in the header", () => {
      const ha = setup();

      saveBlueprint({
        ha,
        payload: {
          domain: "automation",
          path: "demo/linked.yaml",
          yaml: NEW_YAML,
          source_url: "https://example.test/a",
        },
      });

      const header = ha.blueprints.get("automation")?.get("demo/linked.yaml")?.blueprint as Record<
        string,
        unknown
      >;
      expect(header.source_url).toBe("https://example.test/a");
    });

    it("refuses an existing path without allow_override, like HA, and writes over it with it", () => {
      const ha = setup();
      const payload = { domain: "automation", path: EVENING_LIGHT, yaml: NEW_YAML };

      expect(codeOf(() => saveBlueprint({ ha, payload }))).toBe("already_exists");
      expect(saveBlueprint({ ha, payload: { ...payload, allow_override: true } })).toEqual({
        overrides_existing: true,
      });
    });

    it("refuses a text that is no blueprint and one of another domain", () => {
      const ha = setup();

      expect(
        codeOf(() =>
          saveBlueprint({
            ha,
            payload: { domain: "automation", path: "a.yaml", yaml: "just: text" },
          }),
        ),
      ).toBe("invalid_format");
      expect(
        codeOf(() =>
          saveBlueprint({ ha, payload: { domain: "script", path: "a.yaml", yaml: NEW_YAML } }),
        ),
      ).toBe("invalid_format");
    });
  });

  describe("blueprint/delete", () => {
    it("deletes a file nobody uses", () => {
      const ha = setup();

      expect(deleteBlueprint({ ha, payload: { domain: "automation", path: EVENING_LIGHT } })).toBe(
        null,
      );
      expect(ha.blueprints.get("automation")?.has(EVENING_LIGHT)).toBe(false);
    });

    it("refuses a file that is not there", () => {
      expect(
        codeOf(() =>
          deleteBlueprint({ ha: setup(), payload: { domain: "automation", path: "gone.yaml" } }),
        ),
      ).toBe("unknown_error");
    });

    it("refuses while an automation uses it", () => {
      const ha = setup();
      useIt(ha);

      expect(
        codeOf(() =>
          deleteBlueprint({ ha, payload: { domain: "automation", path: EVENING_LIGHT } }),
        ),
      ).toBe("home_assistant_error");
    });
  });

  describe("search/related for blueprints", () => {
    it("tells a blueprint search from another", () => {
      expect(isBlueprintSearch({ item_type: "automation_blueprint" })).toBe(true);
      expect(isBlueprintSearch({ item_type: "script_blueprint" })).toBe(true);
      expect(isBlueprintSearch({ item_type: "entity" })).toBe(false);
      expect(isBlueprintSearch({})).toBe(false);
    });

    it("names the entities made from the file, by kind, and nothing for an unused one", () => {
      const ha = setup();
      useIt(ha);

      expect(
        blueprintUsers({
          ha,
          payload: { item_type: "automation_blueprint", item_id: EVENING_LIGHT },
        }),
      ).toEqual({ automation: ["automation.evening"] });
      expect(
        blueprintUsers({
          ha,
          payload: { item_type: "automation_blueprint", item_id: "demo/other.yaml" },
        }),
      ).toEqual({});
    });

    it("names nothing for a kind that is none", () => {
      const ha = setup();
      useIt(ha);

      expect(
        blueprintUsers({ ha, payload: { item_type: "light_blueprint", item_id: EVENING_LIGHT } }),
      ).toEqual({});
    });
  });

  describe("a flow made from a blueprint", () => {
    const use = { path: EVENING_LIGHT, input: { light: { entity_id: "light.kitchen" } } };

    it("runs as the body with the values, and a plain flow as it is stored", () => {
      const ha = setup();
      const plain = { alias: "Plain", actions: [] };

      expect(filledIn({ ha, kind: "automation", config: plain })).toBe(plain);
      const filled = filledIn({
        ha,
        kind: "automation",
        config: { alias: "Mine", use_blueprint: use },
      });
      expect(filled).not.toHaveProperty("use_blueprint");
      expect(filled).toHaveProperty("actions");
    });

    it("is fine to save with its values and for a plain flow", () => {
      const ha = setup();

      expect(
        blueprintFlowError({ ha, kind: "automation", config: { use_blueprint: use } }),
      ).toBeNull();
      expect(blueprintFlowError({ ha, kind: "automation", config: { alias: "Plain" } })).toBeNull();
    });

    it("is refused for a missing blueprint, a missing value and a malformed use", () => {
      const ha = setup();

      expect(
        blueprintFlowError({
          ha,
          kind: "automation",
          config: { use_blueprint: { path: "gone.yaml" } },
        }),
      ).toContain("Unable to find gone.yaml");
      expect(
        blueprintFlowError({
          ha,
          kind: "automation",
          config: { use_blueprint: { path: EVENING_LIGHT, input: {} } },
        }),
      ).toContain("Missing input");
      expect(
        blueprintFlowError({ ha, kind: "automation", config: { use_blueprint: "text" } }),
      ).toContain("expected a dictionary");
    });
  });
});
