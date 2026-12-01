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
  const loadStoredConfig = jest.fn().mockResolvedValue(CONFIG);
  const saveConfig = jest.fn().mockResolvedValue(undefined);
  const loadRegistryEntries = jest.fn().mockResolvedValue({ "input_button.licht": null });
  const repository: EditorRepository = {
    loadCatalogSources,
    loadConfig,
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
    ...overrides,
  };

  return {
    service: new EditorService(repository, noVersions),
    loadCatalogSources,
    loadConfig,
    saveConfig,
  };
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

  it("opens a flow also when HA does not hand out the registry entries", async () => {
    const { service } = setup({
      loadRegistryEntries: jest.fn().mockRejectedValue(new Error("unknown command")),
    });

    await expect(service.getFlow("automation.licht")).resolves.toMatchObject({
      entityNames: { "input_button.licht": "Licht aus" },
      statePlaces: {},
    });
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
