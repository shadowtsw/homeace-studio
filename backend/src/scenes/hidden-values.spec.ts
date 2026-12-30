import { Logger } from "@nestjs/common";

import type { CategoriesService } from "../categories/categories.service";
import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HA_COMMAND, HA_REST_PATH } from "../ha/ha.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import type { VersionsService } from "../versions/versions.service";
import { HaSceneRepository } from "./repositories/ha-scene.repository";
import type { SceneDeviceNow, SceneValue, SceneView } from "./scene.model";
import { ScenesService } from "./scenes.service";
import { SceneTrialsService } from "./trials/scene-trials.service";

const PIN = "input_text.house_pin";
const OPEN_TEXT = "input_text.welcome_message";
const LAMP = "light.living_room_floor_lamp";
const SCENE = "scene.with_pin";
const SCENE_PATH = `${HA_REST_PATH.sceneConfig}4711`;
const SECRET = "Geheim-7351";
const STORED_PIN = { max: 100, state: SECRET, mode: "password" };
const LAMP_ON = { state: "on", brightness: 90 };
/** As a seal looks that was made before HomeAce restarted: this process cannot open it. */
const OLD_SEAL = "b2xkLXNlYWw";

const versions = { recordSaved: () => Promise.resolve() } as unknown as VersionsService;

function setup() {
  const fake = new FakeHa(createDemoHome());
  fake.call({
    type: "input_text/create",
    payload: { name: "House PIN", min: 0, max: 100, mode: "password" },
  });
  fake.call({
    type: HA_COMMAND.callService,
    payload: {
      domain: "input_text",
      service: "set_value",
      service_data: { value: SECRET },
      target: { entity_id: PIN },
    },
  });
  const saveScene = (entities: Record<string, SceneValue>): void => {
    fake.restPost({ path: SCENE_PATH, body: { id: "4711", name: "With PIN", entities } });
  };
  saveScene({ [PIN]: STORED_PIN, [LAMP]: { state: "on" } });
  const scenes = new HaSceneRepository(
    new DemoHaConnectionService(fake),
    new DemoHaRestService(fake),
  );
  const service = new ScenesService(
    scenes,
    versions,
    {} as unknown as CategoriesService,
    {} as unknown as OverlayRepository,
  );
  const stored = () =>
    (fake.restGet(SCENE_PATH) as { entities: Record<string, SceneValue> }).entities;

  return { scenes, service, stored, saveScene };
}

const valuesOf = (view: SceneView): Record<string, SceneValue> =>
  Object.fromEntries(view.devices.map((item) => [item.entityId, item.values ?? {}]));

describe("a password helper in a scene", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("stays word for word in HA when something else is saved", async () => {
    const { service, stored } = setup();
    const loaded = valuesOf(await service.get(SCENE));
    expect(JSON.stringify(loaded)).not.toContain(SECRET);

    await service.save({
      entityId: SCENE,
      entities: { ...loaded, [LAMP]: LAMP_ON },
      base: loaded,
    });

    expect(JSON.stringify(stored()[PIN])).toBe(JSON.stringify(STORED_PIN));
    expect(stored()[LAMP]).toEqual(LAMP_ON);
  });

  it("stays as HA has it when HomeAce restarted since the scene was loaded", async () => {
    const { service, stored } = setup();
    const loaded = {
      ...valuesOf(await service.get(SCENE)),
      [PIN]: { [HIDDEN_STATE_FIELD]: OLD_SEAL },
    };

    await service.save({ entityId: SCENE, entities: { ...loaded, [LAMP]: LAMP_ON }, base: loaded });

    expect(stored()[PIN]).toEqual(STORED_PIN);
    expect(stored()[LAMP]).toEqual(LAMP_ON);
  });

  it("is refused when it was changed here before that restart; nothing is written", async () => {
    const { service, stored } = setup();
    const loaded = valuesOf(await service.get(SCENE));
    const entities = { ...loaded, [PIN]: { [HIDDEN_STATE_FIELD]: OLD_SEAL }, [LAMP]: LAMP_ON };

    await expect(service.save({ entityId: SCENE, entities, base: loaded })).rejects.toMatchObject({
      response: { message: "SCENE_HIDDEN_VALUE_LOST", params: { entityId: PIN } },
    });
    expect(stored()).toEqual({ [PIN]: STORED_PIN, [LAMP]: { state: "on" } });
  });

  it("says so when HA does not know the helper any more, not for one it knows", async () => {
    const { service, saveScene } = setup();
    const gone = "input_text.gone";
    saveScene({ [PIN]: STORED_PIN, [gone]: { state: SECRET, mode: "text" } });

    const { devices } = await service.get(SCENE);

    const deviceOf = (id: string) => devices.find((item) => item.entityId === id);
    expect(deviceOf(gone)).toMatchObject({ isHelperGone: true, current: null });
    expect(deviceOf(PIN)).not.toHaveProperty("isHelperGone");
    expect(JSON.stringify(devices)).not.toContain(SECRET);
  });

  it("is set in HA by a preview, though the browser only holds the seal", async () => {
    const { scenes, service } = setup();
    const { [PIN]: sealed } = valuesOf(await service.get(SCENE));
    const apply = jest.spyOn(scenes, "apply").mockResolvedValue(null);

    await new SceneTrialsService(scenes, () => 0).preview({
      sceneId: SCENE,
      trialId: "trial-one",
      entities: { [PIN]: sealed },
    });

    expect(apply).toHaveBeenCalledWith({ [PIN]: STORED_PIN });
  });

  it("stays as it is in a preview after a restart; the others are shown and it is named", async () => {
    const { scenes } = setup();
    const apply = jest.spyOn(scenes, "apply").mockResolvedValue(null);
    const trials = new SceneTrialsService(scenes, () => 0);
    const old = { [PIN]: { [HIDDEN_STATE_FIELD]: OLD_SEAL } };

    const whole = { sceneId: SCENE, trialId: "trial-one", entities: { ...old, [LAMP]: LAMP_ON } };
    await expect(trials.preview(whole)).resolves.toEqual({ leftOut: [PIN] });
    expect(apply).toHaveBeenCalledWith({ [LAMP]: LAMP_ON });

    const alone = { sceneId: SCENE, trialId: "trial-two", entities: old };
    await expect(trials.preview(alone)).resolves.toEqual({ leftOut: [PIN] });
    await trials.restore({ sceneId: SCENE, trialId: "trial-two" });
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

/** "Aktuellen Zustand übernehmen" as HomeAce up to 0.17 sent it: it knows no sealed value. */
const takenByOldPage = (now: SceneDeviceNow | null | undefined): SceneValue => {
  const { state, attributes } = now as { state?: string; attributes: Record<string, unknown> };
  return JSON.parse(JSON.stringify({ state, ...attributes })) as SceneValue;
};

describe("a page still open from before the update", () => {
  const REFUSED = { response: { message: "SCENE_HIDDEN_VALUE_OPEN", params: { entityId: PIN } } };
  /** The scene as such a page loaded it, with the value readable. */
  const loadedOpen = { [PIN]: STORED_PIN, [LAMP]: { state: "on" } };

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  async function takenNow(service: ScenesService): Promise<SceneValue> {
    return takenByOldPage((await service.candidate(PIN)).current);
  }

  it("does not empty the value in the scene, and nothing else is saved either", async () => {
    const { service, stored } = setup();
    const entities = { ...loadedOpen, [PIN]: await takenNow(service), [LAMP]: LAMP_ON };

    for (const base of [loadedOpen, valuesOf(await service.get(SCENE)), undefined]) {
      await expect(service.save({ entityId: SCENE, entities, base })).rejects.toMatchObject(
        REFUSED,
      );
    }
    expect(stored()).toEqual(loadedOpen);
  });

  it("puts no value of its own into the scene, whatever it is", async () => {
    const { service, stored } = setup();

    for (const value of [{ state: "" }, { state: null }, {}, { state: "9999", mode: "text" }]) {
      const save = service.save({ entityId: SCENE, entities: { ...loadedOpen, [PIN]: value } });
      await expect(save).rejects.toMatchObject(REFUSED);
    }
    expect(stored()).toEqual(loadedOpen);
  });

  it("goes on saving the rest of the scene while it sends the value back unchanged", async () => {
    const { service, stored } = setup();

    await service.save({
      entityId: SCENE,
      entities: { ...loadedOpen, [LAMP]: LAMP_ON },
      base: loadedOpen,
    });

    expect(stored()).toEqual({ [PIN]: STORED_PIN, [LAMP]: LAMP_ON });
  });

  it("puts none into a new scene, which starts empty", async () => {
    const { service, stored, saveScene } = setup();
    saveScene({});

    const save = service.save({
      entityId: SCENE,
      entities: { [PIN]: await takenNow(service) },
      base: {},
    });

    await expect(save).rejects.toMatchObject(REFUSED);
    expect(stored()).toEqual({});
  });

  it("switches nothing with a preview", async () => {
    const { scenes, service } = setup();
    const apply = jest.spyOn(scenes, "apply").mockResolvedValue(null);
    const trials = new SceneTrialsService(scenes, () => 0);
    const taken = await takenNow(service);

    for (const [trialId, value] of [
      ["trial-one", taken],
      ["trial-two", { state: "" }],
    ] as const) {
      const entities = { [PIN]: value, [LAMP]: LAMP_ON };
      const preview = trials.preview({ sceneId: SCENE, trialId, entities });
      await expect(preview).rejects.toMatchObject(REFUSED);
    }
    expect(apply).not.toHaveBeenCalled();
  });

  it("is told so only for hidden values: an open text goes into scene and preview", async () => {
    const { scenes, service, stored } = setup();
    const apply = jest.spyOn(scenes, "apply").mockResolvedValue(null);
    const entities = { ...loadedOpen, [OPEN_TEXT]: { state: "Hello", mode: "text" } };

    await service.save({ entityId: SCENE, entities, base: loadedOpen });
    await new SceneTrialsService(scenes, () => 0).preview({
      sceneId: SCENE,
      trialId: "trial-one",
      entities: { [OPEN_TEXT]: entities[OPEN_TEXT], [PIN]: { state: "unavailable" } },
    });

    expect(stored()).toEqual(entities);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
