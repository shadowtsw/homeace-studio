import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { LookupsController } from "../lookups/lookups.controller";
import { HA_COMMAND } from "./ha.constants";
import type { HaState } from "./ha.types";

const YAML = "automation.yaml_without_id";

/** The demo home with an automation from YAML without `id`; `restart` takes HA back to its start. */
function setup() {
  const home = createDemoHome();
  home.entities.push({
    entityId: YAML,
    platform: "automation",
    name: "YAML",
    state: "on",
    isStateOnly: true,
  });
  const ha = new DemoHaConnectionService(new FakeHa(home));
  const real = ha.call.bind(ha);
  let isStarting = false;
  jest.spyOn(ha, "call").mockImplementation(async (options) => {
    const answer: unknown = await real(options);
    if (!isStarting) return answer;
    if (options.type === HA_COMMAND.getConfig) return { state: "STARTING" };
    if (options.type !== HA_COMMAND.getStates) return answer;
    return (answer as HaState[]).filter((state) => state.entity_id !== YAML);
  });

  return { ha, restart: () => (isStarting = true) };
}

describe("the lists while HA starts", () => {
  it("the entries keep an automation from YAML without id", async () => {
    const { ha, restart } = setup();
    const repository = new HaEntriesRepository(ha);
    expect(await repository.findOne(YAML)).toMatchObject({ state: "on", isInRegistry: false });

    restart();
    expect(await repository.findOne(YAML)).toMatchObject({
      name: "YAML",
      state: "unavailable",
      isInRegistry: false,
    });
  });

  it("both lists say that something may be missing, also for a server that just started", async () => {
    const { ha, restart } = setup();
    const lists = () => [
      new HaEntriesRepository(ha).findList(),
      new LookupsController(ha).entities("true"),
    ];
    for (const list of await Promise.all(lists())) expect(list.isHaStarting).toBe(false);

    restart();
    for (const list of await Promise.all(lists())) {
      expect(list.isHaStarting).toBe(true);
      expect(list.items.map(({ entityId }) => entityId)).not.toContain(YAML);
    }
  });

  it("the entities do too", async () => {
    const { ha, restart } = setup();
    const lookups = new LookupsController(ha);
    const find = async () =>
      (await lookups.entities("true")).items.find((entity) => entity.entityId === YAML);
    expect(await find()).toBeDefined();

    restart();
    expect(await find()).toMatchObject({ state: "unavailable" });
  });
});
