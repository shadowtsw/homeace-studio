import { EMPTY } from "rxjs";
import { BadRequestException, Logger } from "@nestjs/common";

import { HaRestError } from "../ha/ha-rest.service";
import type { CatalogSources } from "./catalog.mapper";
import { CATALOG_CACHE_MS } from "./editor.constants";
import { EditorService } from "./editor.service";
import type { EditorRepository } from "./repositories/editor.repository";
import type { VersionsService } from "src/versions/versions.service";

/** Versions are not under test here; saving must work without them. */
const noVersions = {
  recordSaved: () => Promise.resolve(),
  keepCurrent: () => Promise.resolve(true),
  writeAsOwn: ({ write }: { write: () => Promise<void> }) => write(),
  recordRename: () => Promise.resolve(),
  prepareDelete: () => Promise.resolve(null),
  markDeleted: () => Promise.resolve(),
} as unknown as VersionsService;

const SOURCES: CatalogSources = {
  triggers: { "button.pressed": { fields: {}, target: null } },
  conditions: {},
  services: {},
  translations: {
    triggers: { "component.button.triggers.pressed.name": "Taste gedrückt" },
    conditions: {},
    services: {},
    selectors: {},
    entities: {},
  },
};

const CONFIG = {
  id: "1718034411822",
  alias: "Licht",
  triggers: [{ trigger: "button.pressed", target: { entity_id: "input_button.licht" } }],
};

function setup(overrides: Partial<EditorRepository> = {}) {
  const loadCatalogSources = jest.fn().mockResolvedValue(SOURCES);
  const loadConfig = jest.fn().mockResolvedValue(CONFIG);
  const loadStorageKey = jest.fn().mockResolvedValue("1718034411822");
  // HA's file: what was saved last is read back
  let file: Record<string, unknown> = CONFIG;
  const loadStoredConfig = jest.fn(() => Promise.resolve(file));
  const saveConfig = jest.fn(({ config }: { config: Record<string, unknown> }) => {
    file = config;
    return Promise.resolve();
  });
  const loadRegistryEntries = jest.fn().mockResolvedValue({ "input_button.licht": null });
  const repository: EditorRepository = {
    storedWritten$: EMPTY,
    loadCatalogSources,
    loadConfig,
    fillBlueprint: jest.fn().mockResolvedValue({}),
    reloadFlows: jest.fn().mockResolvedValue(undefined),
    loadStates: jest
      .fn()
      .mockResolvedValue([
        { entity_id: "input_button.licht", state: "", attributes: { friendly_name: "Licht aus" } },
      ]),
    loadRegistryEntries,
    loadStorageKey,
    loadStoredConfig,
    saveConfig,
    deleteConfig: jest.fn().mockResolvedValue(undefined),
    findEntityId: jest.fn().mockResolvedValue(null),
    loadCategoryId: jest.fn().mockResolvedValue(null),
    loadDevices: jest.fn().mockResolvedValue([]),
    loadEntityRegistry: jest.fn().mockResolvedValue([]),
    loadDeviceWords: jest.fn().mockResolvedValue({}),
    ...overrides,
  };

  return {
    service: new EditorService(repository, noVersions),
    loadCatalogSources,
    loadConfig,
    saveConfig,
  };
}

const BED_LIGHT_REGISTRY_ID = "8f4e2c4d7a1b4e0f9c3d2b1a0e9f8d7c";

/** A device block of each kind: by registry ID, by entity ID, a gone device, a gone entity. */
const DEVICE_CONFIG = {
  id: "1",
  triggers: [
    {
      trigger: "device",
      device_id: "dev_bed",
      domain: "light",
      entity_id: BED_LIGHT_REGISTRY_ID,
      type: "turned_on",
    },
  ],
  conditions: [
    {
      condition: "device",
      device_id: "dev_bed",
      domain: "light",
      entity_id: "light.bed_light",
      type: "is_on",
    },
    {
      condition: "device",
      device_id: "dev_bed",
      domain: "light",
      entity_id: "light.hidden",
      type: "is_on",
    },
  ],
  actions: [
    { device_id: "dev_phone", domain: "mobile_app", type: "notify", message: "Hallo" },
    {
      device_id: "dev_gone",
      domain: "light",
      entity_id: "0123456789abcdef0123456789abcdef",
      type: "turn_on",
    },
    { device_id: "dev_bed", domain: "light", entity_id: "light.gone", type: "turn_off" },
  ],
};

const DEVICES = [
  { id: "dev_bed", name: "Bed Light", name_by_user: null, area_id: null },
  { id: "dev_phone", name: "Pixel 8", name_by_user: "Maras Handy", area_id: null },
];

const ENTITY_REGISTRY = [
  {
    id: BED_LIGHT_REGISTRY_ID,
    entity_id: "light.bed_light",
    name: null,
    original_name: "Bed Light",
  },
  // Disabled: no state, but HA still has it
  {
    id: "77777777777777777777777777777777",
    entity_id: "light.hidden",
    name: null,
    original_name: "Hidden lamp",
  },
];

function deviceSetup(overrides: Partial<EditorRepository> = {}) {
  return setup({
    loadConfig: jest.fn().mockResolvedValue(DEVICE_CONFIG),
    loadStoredConfig: jest.fn().mockResolvedValue(DEVICE_CONFIG),
    loadStates: jest
      .fn()
      .mockResolvedValue([
        { entity_id: "light.bed_light", state: "off", attributes: { friendly_name: "Bed Light" } },
      ]),
    loadRegistryEntries: jest.fn().mockResolvedValue({}),
    loadDevices: jest.fn().mockResolvedValue(DEVICES),
    loadEntityRegistry: jest.fn().mockResolvedValue(ENTITY_REGISTRY),
    ...overrides,
  });
}

describe("EditorService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("builds the catalog once and serves it from the cache until it expires", async () => {
    const { service, loadCatalogSources } = setup();

    const first = await service.getCatalog({ language: "de", now: 0 });
    await service.getCatalog({ language: "de", now: CATALOG_CACHE_MS - 1 });
    await service.getCatalog({ language: "de", now: CATALOG_CACHE_MS + 1 });

    expect(first.triggers["button.pressed"]?.name).toBe("Taste gedrückt");
    expect(loadCatalogSources).toHaveBeenCalledTimes(2);
  });

  it("names HA's version in the catalog, for words that changed with a release", async () => {
    const { service } = setup({
      loadCatalogSources: jest.fn().mockResolvedValue({ ...SOURCES, haVersion: "2026.11.3" }),
    });
    const { service: silent } = setup();

    expect((await service.getCatalog({ language: "es" })).haVersion).toBe("2026.11.3");
    expect(await silent.getCatalog({ language: "es" })).not.toHaveProperty("haVersion");
  });

  it("falls back to German for unsupported languages", async () => {
    const { service, loadCatalogSources } = setup();

    await service.getCatalog({ language: "it" });

    expect(loadCatalogSources).toHaveBeenCalledWith("de");
  });

  it("returns the config of an automation with the names of its entities", async () => {
    const { service, loadConfig } = setup();

    const flow = await service.getFlow("automation.licht");

    expect(loadConfig).toHaveBeenCalledWith({ kind: "automation", entityId: "automation.licht" });
    expect(flow.entityNames).toEqual({ "input_button.licht": "Licht aus" });
    expect(flow.isEditable).toBe(true);
  });

  it("says where HA's words for the states of its entities are", async () => {
    const config = {
      id: "1",
      triggers: [{ trigger: "state", entity_id: ["binary_sensor.tuer", "light.flur"], to: "on" }],
    };
    const states = [
      { entity_id: "binary_sensor.tuer", state: "off", attributes: { device_class: "door" } },
      { entity_id: "light.flur", state: "off", attributes: {} },
      { entity_id: "binary_sensor.andere", state: "off", attributes: { device_class: "motion" } },
    ];
    const loadRegistryEntries = jest.fn().mockResolvedValue({
      "binary_sensor.tuer": { platform: "hue", translation_key: "contact" },
      "light.flur": null,
    });
    const { service } = setup({
      loadConfig: jest.fn().mockResolvedValue(config),
      loadStates: jest.fn().mockResolvedValue(states),
      loadRegistryEntries,
    });

    const flow = await service.getFlow("automation.licht");

    expect(flow.statePlaces).toEqual({
      "binary_sensor.tuer": ["hue.binary_sensor.contact", "binary_sensor.door"],
    });
    expect(loadRegistryEntries).toHaveBeenCalledWith(["binary_sensor.tuer", "light.flur"]);
  });

  it("names the automations and scripts in a run right now", async () => {
    const states = [
      { entity_id: "automation.a", state: "on", attributes: { current: 1 } },
      { entity_id: "automation.b", state: "on", attributes: { current: 0 } },
      { entity_id: "script.c", state: "on", attributes: {} },
      { entity_id: "script.d", state: "off", attributes: {} },
      { entity_id: "automation.e", state: "on", attributes: { current: 2 } },
    ];
    const { service } = setup({ loadStates: jest.fn().mockResolvedValue(states) });

    const running = await service.runningOf([
      "automation.a",
      "automation.b",
      "script.c",
      "script.d",
    ]);

    expect(running).toEqual(["automation.a", "script.c"]);
    expect(await service.runningOf([])).toEqual([]);
  });

  it("opens a flow also when HA does not hand out the registry entries", async () => {
    const { service } = setup({
      loadRegistryEntries: jest.fn().mockRejectedValue(new Error("unknown command")),
    });

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      entityNames: { "input_button.licht": "Licht aus" },
      statePlaces: {},
    });
  });

  it("names the devices and entities of device blocks and says which HA no longer has", async () => {
    const { service } = deviceSetup();

    const flow = await service.getFlow("automation.licht");

    expect(flow.deviceNames).toEqual({
      dev_bed: "Bed Light",
      dev_phone: "Maras Handy",
      dev_gone: null,
    });
    expect(flow.deviceEntities).toEqual({
      [BED_LIGHT_REGISTRY_ID]: "light.bed_light",
      "light.bed_light": "light.bed_light",
      "light.hidden": "light.hidden",
      "0123456789abcdef0123456789abcdef": null,
      "light.gone": null,
    });
    expect(flow.entityNames).toMatchObject({
      "light.bed_light": "Bed Light",
      "light.hidden": "Hidden lamp",
    });
  });

  it("asks HA for devices only when the flow has device blocks", async () => {
    const loadDevices = jest.fn().mockResolvedValue([]);
    const loadEntityRegistry = jest.fn().mockResolvedValue([]);
    const { service } = setup({ loadDevices, loadEntityRegistry });

    const flow = await service.getFlow("automation.licht");

    expect(loadDevices).not.toHaveBeenCalled();
    expect(loadEntityRegistry).not.toHaveBeenCalled();
    expect(flow.deviceNames).toEqual({});
    expect(flow.deviceEntities).toEqual({});
  });

  it("needs no entity registry when every entity of a device block has a state", async () => {
    const config = {
      id: "1",
      actions: [
        { device_id: "dev_bed", domain: "light", entity_id: "light.bed_light", type: "turn_on" },
      ],
    };
    const loadEntityRegistry = jest.fn().mockResolvedValue([]);
    const { service } = deviceSetup({
      loadConfig: jest.fn().mockResolvedValue(config),
      loadStoredConfig: jest.fn().mockResolvedValue(config),
      loadEntityRegistry,
    });

    const flow = await service.getFlow("automation.licht");

    expect(loadEntityRegistry).not.toHaveBeenCalled();
    expect(flow.deviceEntities).toEqual({ "light.bed_light": "light.bed_light" });
  });

  it("opens a flow with device blocks also when HA does not hand out its registries", async () => {
    const { service } = deviceSetup({
      loadDevices: jest.fn().mockRejectedValue(new Error("unknown command")),
    });

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      deviceNames: {},
      deviceEntities: {},
    });
  });

  it("loads HA's words of device blocks per integration once and keeps them a while", async () => {
    const loadDeviceWords = jest.fn().mockResolvedValue({
      "component.light.device_automation.action_type.turn_on": "{entity_name} einschalten",
      "component.light.services.turn_on.name": "Einschalten",
    });
    const { service } = setup({ loadDeviceWords });
    const words = (domains: string[], now: number) =>
      service.getDeviceWords({ language: "de", domains, now });

    const first = await words(["light", "zha"], 0);
    const second = await words(["light"], 1);
    await words(["light", "mqtt"], 2);
    await words(["light"], CATALOG_CACHE_MS + 1);

    const turnOn = { "action_type.turn_on": "{entity_name} einschalten" };
    expect(first).toEqual({ light: turnOn, zha: {} });
    expect(second).toEqual({ light: turnOn });
    expect(loadDeviceWords.mock.calls).toEqual([
      [{ language: "de", domains: ["light", "zha"] }],
      [{ language: "de", domains: ["mqtt"] }],
      [{ language: "de", domains: ["light"] }],
    ]);
  });

  it("asks HA for the words of device blocks in German when the language is unknown", async () => {
    const loadDeviceWords = jest.fn().mockResolvedValue({});
    const { service } = setup({ loadDeviceWords });

    await service.getDeviceWords({ language: "it", domains: ["light"] });
    const none = await service.getDeviceWords({ language: "de", domains: [] });

    expect(loadDeviceWords).toHaveBeenCalledTimes(1);
    expect(loadDeviceWords).toHaveBeenCalledWith({ language: "de", domains: ["light"] });
    expect(none).toEqual({});
  });

  it("marks flows outside automations.yaml / scripts.yaml as read-only", async () => {
    const { service } = setup({ loadStoredConfig: jest.fn().mockResolvedValue(null) });

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      isEditable: false,
    });
  });

  it("marks flows without a storage key as read-only", async () => {
    const withoutKey = setup({ loadStorageKey: jest.fn().mockResolvedValue(null) });

    await expect(withoutKey.service.getFlow("automation.licht")).resolves.toMatchObject({
      isEditable: false,
      blueprint: null,
    });
  });

  // HA's real answers: WS automation/config is filled in, only REST names the blueprint (0.15.1 B1)
  const FILLED_IN = {
    id: "1",
    alias: "Bewegung Flur",
    mode: "restart",
    max_exceeded: "silent",
    triggers: [{ trigger: "state", entity_id: "binary_sensor.flur", to: "on" }],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.flur" } }],
  };
  const STORED_BLUEPRINT = {
    id: "1",
    alias: "Bewegung Flur",
    use_blueprint: {
      path: "homeassistant/motion_light.yaml",
      input: { motion_entity: "binary_sensor.flur", light_target: { entity_id: "light.flur" } },
    },
  };
  const blueprintSetup = () =>
    setup({
      loadConfig: jest.fn().mockResolvedValue(FILLED_IN),
      loadStoredConfig: jest.fn().mockResolvedValue(STORED_BLUEPRINT),
    });

  it("shows blueprint flows read-only, recognised by the stored config", async () => {
    const { service } = blueprintSetup();

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      isEditable: false,
      blueprint: "homeassistant/motion_light.yaml",
    });
  });

  it("names a blueprint flow's own mode only when the stored config has one (0.17.0)", async () => {
    // The filled-in config says "restart" either way: it is the blueprint's here
    const plain = await blueprintSetup().service.getFlow("automation.licht");
    expect(plain).not.toHaveProperty("ownMode");

    const own = setup({
      loadConfig: jest.fn().mockResolvedValue({ ...FILLED_IN, mode: "parallel" }),
      loadStoredConfig: jest.fn().mockResolvedValue({ ...STORED_BLUEPRINT, mode: "parallel" }),
    });
    await expect(own.service.getFlow("automation.licht")).resolves.toMatchObject({
      blueprint: "homeassistant/motion_light.yaml",
      ownMode: "parallel",
    });
  });

  it("refuses to save a blueprint flow, also when the filled-in config comes back unchanged", async () => {
    const { service, saveConfig } = blueprintSetup();

    await expect(
      service.saveFlow({ entityId: "automation.licht", config: FILLED_IN }),
    ).rejects.toMatchObject({ response: { message: "FLOW_NOT_EDITABLE" } });
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("still finds a blueprint flow for deleting, duplicating and renaming references", async () => {
    const { service } = blueprintSetup();

    await expect(service.requireStoredFlow("automation.licht")).resolves.toEqual({
      kind: "automation",
      key: "1718034411822",
      stored: STORED_BLUEPRINT,
    });
  });

  it("reads the blueprint and stored values of a blueprint flow", async () => {
    const { service } = blueprintSetup();

    await expect(service.getBlueprintUse("automation.licht")).resolves.toEqual({
      kind: "automation",
      path: "homeassistant/motion_light.yaml",
      input: STORED_BLUEPRINT.use_blueprint.input,
      stored: STORED_BLUEPRINT,
    });
  });

  it("saves new values of a blueprint flow and keeps its own keys (A4)", async () => {
    const stored = { ...STORED_BLUEPRINT, mode: "queued" };
    const { service, saveConfig } = setup({
      loadConfig: jest.fn().mockResolvedValue(FILLED_IN),
      loadStoredConfig: jest.fn().mockResolvedValue(stored),
    });
    const input = { motion_entity: "binary_sensor.kueche", light_target: { area_id: "kueche" } };

    await service.saveBlueprintInput({ entityId: "automation.licht", input });

    expect(saveConfig).toHaveBeenCalledWith({
      kind: "automation",
      key: "1718034411822",
      config: {
        ...stored,
        use_blueprint: { path: "homeassistant/motion_light.yaml", input },
      },
    });
  });

  it("moves a blueprint flow onto another file with three saves, keeping its state before", async () => {
    const { service, saveConfig } = blueprintSetup();
    const input = { motion_entity: "binary_sensor.flur" };

    await service.moveToBlueprint({
      entityId: "automation.licht",
      path: "homeace/licht_v1.yaml",
      input,
    });

    const moved = { ...STORED_BLUEPRINT, use_blueprint: { path: "homeace/licht_v1.yaml", input } };
    expect(
      saveConfig.mock.calls.map(([options]) => (options as { config: unknown }).config),
    ).toEqual([moved, { ...moved, description: " " }, moved]);
  });

  it("refuses blueprint values for a flow of its own", async () => {
    const { service, saveConfig } = setup();

    await expect(service.getBlueprintUse("automation.licht")).rejects.toMatchObject({
      response: { message: "BLUEPRINT_NOT_USED" },
    });
    await expect(
      service.saveBlueprintInput({ entityId: "automation.licht", input: {} }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_NOT_USED" } });
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("shows a flow read-only when it holds a number that would be saved rounded", async () => {
    const config = { ...CONFIG, variables: { id: JSON.parse("123456789012345678") as number } };
    const { service } = setup({
      loadConfig: jest.fn().mockResolvedValue(config),
      loadStoredConfig: jest.fn().mockResolvedValue(config),
    });

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      isEditable: false,
      hasUnsafeNumber: true,
      blueprint: null,
    });
  });

  it("refuses entries that have no flow", async () => {
    const { service } = setup();

    await expect(service.getFlow("scene.kino")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("saves the whole config under its key and keeps the automation id", async () => {
    const { service, saveConfig } = setup();
    const edited = { ...CONFIG, id: "changed", alias: "Licht neu", unknown_field: { a: 1 } };

    const flow = await service.saveFlow({ entityId: "automation.licht", config: edited });

    expect(saveConfig).toHaveBeenCalledWith({
      kind: "automation",
      key: "1718034411822",
      config: {
        ...edited,
        id: "1718034411822",
      },
    });
    expect(flow.config).toMatchObject({ alias: "Licht neu", unknown_field: { a: 1 } });
    expect(flow.isEditable).toBe(true);
  });

  it("refuses a block description over 100 characters or with a line break (Fund 17)", async () => {
    const { service, saveConfig } = setup();
    const config = {
      ...CONFIG,
      actions: [
        { delay: 1, alias: "x".repeat(101) },
        { delay: 2, alias: "a\nb" },
      ],
    };

    await expect(service.saveFlow({ entityId: "automation.licht", config })).rejects.toMatchObject({
      response: {
        message: "VALIDATION_FAILED",
        fields: [
          { field: "config.actions.0.alias", message: "MAX_LENGTH" },
          { field: "config.actions.1.alias", message: "INVALID_VALUE" },
        ],
      },
    });
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("keeps a long description HA already had, also where its block moved", async () => {
    const long = "x".repeat(140);
    const stored = { ...CONFIG, actions: [{ delay: 1 }, { delay: 2, alias: long }] };
    const { service, saveConfig } = setup({
      loadConfig: jest.fn().mockResolvedValue(stored),
      loadStoredConfig: jest.fn().mockResolvedValue(stored),
    });
    const config = {
      ...CONFIG,
      actions: [
        { delay: 2, alias: long },
        { delay: 1, alias: "kurz" },
      ],
    };

    await service.saveFlow({ entityId: "automation.licht", config });

    expect(saveConfig).toHaveBeenCalled();
  });

  it("refuses a new name with a tab, keeps one HA has in its file (265 F6)", async () => {
    const TAB = String.fromCharCode(9);
    const stored = { ...CONFIG, alias: `Licht${TAB}an` };
    const { service, saveConfig } = setup({
      loadConfig: jest.fn().mockResolvedValue(stored),
      loadStoredConfig: jest.fn().mockResolvedValue(stored),
    });
    const renamed = { ...stored, alias: `Licht${TAB}neu` };

    await expect(
      service.saveFlow({ entityId: "automation.licht", config: renamed }),
    ).rejects.toMatchObject({ response: { message: "ENTRY_NAME_CHARACTERS" } });
    expect(saveConfig).not.toHaveBeenCalled();

    await service.saveFlow({ entityId: "automation.licht", config: { ...stored, mode: "single" } });
    expect(saveConfig).toHaveBeenCalled();
  });

  it("saves scripts without adding an id", async () => {
    const script = { alias: "Gute Nacht", sequence: [] };
    const { service, saveConfig } = setup({
      loadConfig: jest.fn().mockResolvedValue(script),
      loadStorageKey: jest.fn().mockResolvedValue("gute_nacht"),
    });

    await service.saveFlow({ entityId: "script.gute_nacht", config: script });

    expect(saveConfig).toHaveBeenCalledWith({ kind: "script", key: "gute_nacht", config: script });
  });

  it("refuses to save flows HA does not keep in its files", async () => {
    const { service, saveConfig } = setup({ loadStoredConfig: jest.fn().mockResolvedValue(null) });

    await expect(
      service.saveFlow({ entityId: "automation.licht", config: CONFIG }),
    ).rejects.toMatchObject({
      response: { message: "FLOW_NOT_EDITABLE" },
    });
    expect(saveConfig).not.toHaveBeenCalled();
  });

  it("turns a rejection by HA into FLOW_INVALID with HA's reason", async () => {
    const { service } = setup({
      saveConfig: jest
        .fn()
        .mockRejectedValue(new HaRestError(400, "Message malformed: required key not provided")),
    });

    await expect(
      service.saveFlow({ entityId: "automation.licht", config: CONFIG }),
    ).rejects.toMatchObject({
      response: {
        message: "FLOW_INVALID",
        params: { reason: "Message malformed: required key not provided" },
      },
    });
  });
});
