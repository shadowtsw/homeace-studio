import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { DEMO_LIMITS } from "../demo.constants";
import { createDemoHome } from "../demo-home";
import { DemoLimitError } from "../demo-limit.error";
import { FakeHa } from "./fake-ha";

function registrySize(fake: FakeHa): number {
  return (fake.call({ type: HA_COMMAND.entityRegistryList }) as HaEntityRegistryEntry[]).length;
}

/** Fills the registry with helpers until it is full. */
function fillEntries(fake: FakeHa): void {
  for (let n = registrySize(fake); n < DEMO_LIMITS.entries; n++) {
    fake.call({ type: "input_boolean/create", payload: { name: `Filler ${n}` } });
  }
}

describe("upper limits of the invented home", () => {
  it("starts well below every limit", () => {
    const fake = new FakeHa(createDemoHome());

    expect(registrySize(fake)).toBeLessThan(DEMO_LIMITS.entries / 2);
  });

  it("refuses one more entry on every way, and leaves nothing behind", () => {
    const fake = new FakeHa(createDemoHome());
    fillEntries(fake);

    expect(() =>
      fake.call({ type: "input_boolean/create", payload: { name: "One more" } }),
    ).toThrow(DemoLimitError);
    expect(() =>
      fake.restPost({ path: `${HA_REST_PATH.automationConfig}new_one`, body: { alias: "New" } }),
    ).toThrow(DemoLimitError);
    expect(() =>
      fake.restPost({ path: `${HA_REST_PATH.sceneConfig}new_one`, body: { name: "New" } }),
    ).toThrow(DemoLimitError);
    expect(() => fake.restGet(`${HA_REST_PATH.automationConfig}new_one`)).not.toThrow();
    expect(fake.restGet(`${HA_REST_PATH.automationConfig}new_one`)).toBeNull();
    expect(registrySize(fake)).toBe(DEMO_LIMITS.entries);
  });

  it("still saves what is there when full", () => {
    const fake = new FakeHa(createDemoHome());
    fake.restPost({ path: `${HA_REST_PATH.automationConfig}mine`, body: { alias: "Mine" } });
    fillEntries(fake);

    expect(() =>
      fake.restPost({ path: `${HA_REST_PATH.automationConfig}mine`, body: { alias: "Renamed" } }),
    ).not.toThrow();
  });

  it("refuses an automation, script or scene larger than the demo keeps, and keeps the old one", () => {
    const fake = new FakeHa(createDemoHome());
    const large = "x".repeat(DEMO_LIMITS.configJsonLength);
    fake.restPost({ path: `${HA_REST_PATH.automationConfig}mine`, body: { alias: "Mine" } });

    expect(() =>
      fake.restPost({
        path: `${HA_REST_PATH.automationConfig}mine`,
        body: { alias: "Mine", description: large },
      }),
    ).toThrow(DemoLimitError);
    expect(() =>
      fake.restPost({ path: `${HA_REST_PATH.scriptConfig}big`, body: { alias: large } }),
    ).toThrow(DemoLimitError);
    expect(() =>
      fake.restPost({ path: `${HA_REST_PATH.sceneConfig}big`, body: { name: large } }),
    ).toThrow(DemoLimitError);
    expect(fake.restGet(`${HA_REST_PATH.automationConfig}mine`)).toEqual({ alias: "Mine" });
    expect(fake.restGet(`${HA_REST_PATH.scriptConfig}big`)).toBeNull();
  });

  it("keeps every config of the demo home well below the size limit", () => {
    const configs = createDemoHome().entities.flatMap(({ config }) => (config ? [config] : []));

    expect(configs.length).toBeGreaterThan(0);
    for (const config of configs) {
      expect(JSON.stringify(config).length).toBeLessThan(DEMO_LIMITS.configJsonLength / 2);
    }
  });

  it("refuses a group helper when full, in its last step", () => {
    const fake = new FakeHa(createDemoHome());
    fillEntries(fake);
    const menu = fake.restPost({
      path: HA_REST_PATH.configEntryFlow,
      body: { handler: "group" },
    }) as { flow_id: string };
    const step = `${HA_REST_PATH.configEntryFlow}/${menu.flow_id}`;
    fake.restPost({ path: step, body: { next_step_id: "light" } });

    expect(() =>
      fake.restPost({ path: step, body: { name: "Group", entities: ["light.kitchen"] } }),
    ).toThrow(DemoLimitError);
  });

  it("keeps the number of unfinished group dialogs down", () => {
    const fake = new FakeHa(createDemoHome());
    const open = (): unknown =>
      fake.restPost({ path: HA_REST_PATH.configEntryFlow, body: { handler: "group" } });

    for (let n = fake.openGroupDialogs; n < DEMO_LIMITS.openGroupDialogs; n++) open();

    expect(open).toThrow(DemoLimitError);
  });

  it("refuses more folders of one kind, areas and labels", () => {
    const fake = new FakeHa(createDemoHome());
    const create = (type: string, name: string, scope?: string): unknown =>
      fake.call({ type, payload: { name, ...(scope ? { scope } : {}) } });
    const fill = (type: string, limit: number, list: string, scope?: string): void => {
      const size = (): number =>
        (fake.call({ type: list, payload: scope ? { scope } : {} }) as unknown[]).length;
      for (let n = size(); n < limit; n++) create(type, `Filler ${n}`, scope);
    };

    fill(
      HA_COMMAND.categoryRegistryCreate,
      DEMO_LIMITS.foldersPerKind,
      HA_COMMAND.categoryRegistryList,
      "automation",
    );
    fill(HA_COMMAND.areaRegistryCreate, DEMO_LIMITS.areas, HA_COMMAND.areaRegistryList);
    fill(HA_COMMAND.labelRegistryCreate, DEMO_LIMITS.labels, HA_COMMAND.labelRegistryList);

    expect(() => create(HA_COMMAND.categoryRegistryCreate, "More", "automation")).toThrow(
      DemoLimitError,
    );
    expect(() => create(HA_COMMAND.categoryRegistryCreate, "More", "script")).not.toThrow();
    expect(() => create(HA_COMMAND.areaRegistryCreate, "More")).toThrow(DemoLimitError);
    expect(() => create(HA_COMMAND.labelRegistryCreate, "More")).toThrow(DemoLimitError);
  });

  describe("blueprints", () => {
    const yamlOf = (name: string, domain = "automation"): string =>
      `blueprint:\n  name: ${name}\n  domain: ${domain}\n  input: {}\ntriggers: []\nactions: []\n`;
    const save = (fake: FakeHa, path: string, yaml: string, allowOverride = false): unknown =>
      fake.call({
        type: HA_COMMAND.blueprintSave,
        payload: { domain: "automation", path, yaml, allow_override: allowOverride },
      });
    const count = (fake: FakeHa, domain = "automation"): number =>
      Object.keys(fake.call({ type: HA_COMMAND.blueprintList, payload: { domain } }) as object)
        .length;

    it("refuses one more of a kind when full, but still overwrites one", () => {
      const fake = new FakeHa(createDemoHome());
      expect(count(fake)).toBeLessThan(DEMO_LIMITS.blueprintsPerDomain / 2);
      for (let n = count(fake); n < DEMO_LIMITS.blueprintsPerDomain; n++) {
        save(fake, `filler/${n}`, yamlOf(`Filler ${n}`));
      }

      expect(() => save(fake, "more/one", yamlOf("One more"))).toThrow(DemoLimitError);
      expect(() =>
        save(fake, `filler/${DEMO_LIMITS.blueprintsPerDomain - 1}`, yamlOf("Changed"), true),
      ).not.toThrow();
      expect(count(fake)).toBe(DEMO_LIMITS.blueprintsPerDomain);
      expect(count(fake, "script")).toBeLessThan(DEMO_LIMITS.blueprintsPerDomain);
    });

    it("refuses a blueprint text larger than the demo keeps, also when overwriting", () => {
      const fake = new FakeHa(createDemoHome());
      save(fake, "mine/small", yamlOf("Small"));
      const large = yamlOf("Large") + `# ${"x".repeat(DEMO_LIMITS.blueprintYamlLength)}\n`;

      expect(() => save(fake, "mine/large", large)).toThrow(DemoLimitError);
      expect(() => save(fake, "mine/small", large, true)).toThrow(DemoLimitError);
      expect(
        fake.call({ type: HA_COMMAND.blueprintList, payload: { domain: "automation" } }),
      ).not.toHaveProperty("mine/large.yaml");
    });
  });
});
