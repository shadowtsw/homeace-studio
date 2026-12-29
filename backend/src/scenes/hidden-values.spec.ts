import { Logger } from "@nestjs/common";

import type { CategoriesService } from "../categories/categories.service";
import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HA_REST_PATH } from "../ha/ha.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import type { VersionsService } from "../versions/versions.service";
import { HaSceneRepository } from "./repositories/ha-scene.repository";
import type { SceneValue, SceneView } from "./scene.model";
import { ScenesService } from "./scenes.service";
import { SceneTrialsService } from "./trials/scene-trials.service";

const PIN = "input_text.house_pin";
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
  const entities = { [PIN]: STORED_PIN, [LAMP]: { state: "on" } };
  fake.restPost({ path: SCENE_PATH, body: { id: "4711", name: "With PIN", entities } });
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

  return { scenes, service, stored };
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
});
