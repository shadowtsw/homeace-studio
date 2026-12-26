import { FlowSetUp } from "../../editor/flow-set-up";
import { HaEditorRepository } from "../../editor/repositories/ha-editor.repository";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaState } from "../../ha/ha.types";
import { DemoHaConnectionService, DemoHaRestService } from "../demo-ha.services";
import { createDemoHome } from "../demo-home";
import { FakeHa } from "./fake-ha";

const AUTOMATION = "automation.terrace_light_on_motion";
const SCRIPT = "script.terrace_evening_mood";
const SCRIPT_KEY = "terrace_evening_mood";
const CONFIG = { automation: HA_COMMAND.automationConfig, script: HA_COMMAND.scriptConfig };

const kindOf = (entityId: string) => (entityId.startsWith("script.") ? "script" : "automation");
/** The code of the error HA answers the call with; null when it answers. */
function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "no code";
  }
}
const stateOf = (fake: FakeHa, entityId: string) =>
  (fake.call({ type: HA_COMMAND.getStates }) as HaState[]).find(
    (state) => state.entity_id === entityId,
  );
const configOf = (fake: FakeHa, entityId: string) =>
  fake.call({ type: CONFIG[kindOf(entityId)], payload: { entity_id: entityId } });
const setDisabled = (fake: FakeHa, entityId: string, isDisabled: boolean) =>
  fake.call({
    type: HA_COMMAND.entityRegistryUpdate,
    payload: { entity_id: entityId, disabled_by: isDisabled ? "user" : null },
  });
const reload = (fake: FakeHa, domain: string, id?: string) =>
  fake.call({
    type: HA_COMMAND.callService,
    payload: { domain, service: "reload", ...(id ? { service_data: { id } } : {}) },
  });
const uniqueIdOf = (fake: FakeHa, entityId: string) =>
  (
    fake.call({ type: HA_COMMAND.entityRegistryGet, payload: { entity_id: entityId } }) as {
      unique_id: string;
    }
  ).unique_id;

/** The fake HA is as the real one where Funde 109 to 112 came from (measured on HA 2026.12.3). */
describe("FakeHa: disabled and enabled automations and scripts", () => {
  it.each([AUTOMATION, SCRIPT])(
    "does not hand out the config of the disabled %s, the file still has it",
    (entityId) => {
      const fake = new FakeHa(createDemoHome());
      const kind = kindOf(entityId);
      const path = kind === "script" ? HA_REST_PATH.scriptConfig : HA_REST_PATH.automationConfig;
      const key = uniqueIdOf(fake, entityId);

      setDisabled(fake, entityId, true);

      expect(codeOf(() => configOf(fake, entityId))).toBe("not_found");
      expect(stateOf(fake, entityId)).toBeUndefined();
      expect(fake.restGet(path + key)).not.toBeNull();
    },
  );

  it.each([AUTOMATION, SCRIPT])(
    "leaves the enabled %s unavailable and without config until it reloads",
    (entityId) => {
      const fake = new FakeHa(createDemoHome());
      const before = stateOf(fake, entityId)?.state;
      setDisabled(fake, entityId, true);

      setDisabled(fake, entityId, false);

      expect(stateOf(fake, entityId)).toMatchObject({
        state: "unavailable",
        attributes: { restored: true },
      });
      expect(codeOf(() => configOf(fake, entityId))).toBe("not_found");

      reload(fake, kindOf(entityId));

      expect(stateOf(fake, entityId)?.state).toBe(before);
      expect(stateOf(fake, entityId)?.attributes).not.toHaveProperty("restored");
      expect(configOf(fake, entityId)).toBeDefined();
    },
  );

  it("sets up only the automation named by id; scripts refuse an id", () => {
    const fake = new FakeHa(createDemoHome());
    const OTHER = "automation.retract_awning_in_wind";
    for (const entityId of [AUTOMATION, OTHER, SCRIPT]) {
      setDisabled(fake, entityId, true);
      setDisabled(fake, entityId, false);
    }

    reload(fake, "automation", uniqueIdOf(fake, AUTOMATION));

    expect(stateOf(fake, AUTOMATION)?.state).not.toBe("unavailable");
    expect(stateOf(fake, OTHER)?.state).toBe("unavailable");
    expect(codeOf(() => reload(fake, "script", SCRIPT_KEY))).toBe("invalid_format");
    expect(stateOf(fake, SCRIPT)?.state).toBe("unavailable");
  });

  it("sets an enabled automation up when its config is saved, like HA's own reload after it", () => {
    const fake = new FakeHa(createDemoHome());
    const key = uniqueIdOf(fake, AUTOMATION);
    const path = HA_REST_PATH.automationConfig + key;
    setDisabled(fake, AUTOMATION, true);
    setDisabled(fake, AUTOMATION, false);

    fake.restPost({ path, body: fake.restGet(path) });

    expect(stateOf(fake, AUTOMATION)?.state).not.toBe("unavailable");
  });

  it("starts nothing for a disabled one, and has no service of a disabled script", async () => {
    const fake = new FakeHa(createDemoHome());
    const runs = () =>
      (fake.call({ type: HA_COMMAND.traceList, payload: { domain: "automation" } }) as unknown[])
        .length;
    const before = runs();
    setDisabled(fake, AUTOMATION, true);
    setDisabled(fake, SCRIPT, true);

    await fake.call({
      type: HA_COMMAND.callService,
      payload: { domain: "automation", service: "trigger", target: { entity_id: AUTOMATION } },
    });

    expect(runs()).toBe(before);
    expect(
      codeOf(() =>
        fake.call({
          type: HA_COMMAND.callService,
          payload: { domain: "script", service: SCRIPT_KEY },
        }),
      ),
    ).toBe("not_found");
  });

  it("is set up by HomeAce right after enabling (Fund 112): done, and the state is back", async () => {
    const fake = new FakeHa(createDemoHome());
    const editor = new HaEditorRepository(
      new DemoHaConnectionService(fake),
      new DemoHaRestService(fake),
    );
    const setUp = new FlowSetUp(editor, () => Promise.resolve());

    for (const entityId of [AUTOMATION, SCRIPT]) {
      const before = stateOf(fake, entityId)?.state;
      setDisabled(fake, entityId, true);
      setDisabled(fake, entityId, false);

      await expect(setUp.afterEnabled(entityId)).resolves.toBe("done");

      expect(stateOf(fake, entityId)?.state).toBe(before);
    }
  });
});
