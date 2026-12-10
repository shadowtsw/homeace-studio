// Checks for the block catalog, the texts from HA, flows and scenes: the 🔴 rows of
// docs/ha-compatibility.md.

import { isDeepStrictEqual } from "node:util";
import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TEST_DATA, TIMING } from "./constants.mjs";
import { SINCE } from "./older-ha.mjs";

const CATALOG_PARTS = ["triggers", "conditions", "actions"];
/** Since when HA has something in these parts; actions are always there. */
const PART_SINCE = { triggers: SINCE.newBlocks, conditions: SINCE.newBlocks };
/** A name that is the key itself, or a raw translation key, means HA's text was not found. */
const RAW_NAME = /component\.|\[%key/;
const FLOW_KIND = { automation: "automation", script: "script" };
/** What the app offers for HA's selector "automation_behavior" (BEHAVIORS in valueEditors.ts). */
const BEHAVIORS = { trigger: ["each", "first", "all"], condition: ["any", "all"] };

const automationChecks = Object.values(TEST_DATA.automations).map(({ id, name }) => ({
  area: "Flow format",
  name: `"${name}": read, save unchanged, HA keeps the same config`,
  run: (context) => checkUnchangedSave(context, { kind: FLOW_KIND.automation, key: id, name }),
}));

export const FLOW_CHECKS = [
  { area: "Core", name: "the app loads every kind of entry", run: checkEntryKinds },
  {
    area: "Block catalog",
    name: "catalog in German: groups, names, fields, scripts by name",
    run: (context) => checkCatalog(context, "de"),
  },
  {
    area: "Texts from HA",
    name: "catalog in English",
    run: (context) => checkCatalog(context, "en"),
  },
  {
    area: "Words for states",
    name: "states and attributes; every entity says where its words are and what it has",
    run: checkStateWords,
  },
  ...automationChecks,
  {
    area: "Flow format",
    name: "script: read, save unchanged",
    run: (context) =>
      checkUnchangedSave(context, {
        kind: FLOW_KIND.script,
        key: TEST_DATA.script.key,
        name: TEST_DATA.script.name,
      }),
  },
  { area: "Flow format", name: "change a value and save", run: checkValueChange },
  {
    area: "Flow files",
    name: "create and delete an automation and a script",
    run: checkCreateDelete,
  },
  {
    area: "Blueprint",
    name: "a blueprint automation is read-only, saving it is refused, it stays a blueprint",
    run: checkBlueprintReadOnly,
  },
  {
    area: "Blueprint",
    name: "deleted in HA: in the trash without another reload, comes back as a blueprint",
    run: checkDeletedInHa,
  },
  {
    area: "Scene file",
    name: "create a scene, add a light: saving switches nothing",
    run: checkSceneSave,
  },
  { area: "Scene file", name: "preview switches, restore goes back", run: checkScenePreview },
  { area: "Scene file", name: "read the existing scene", run: checkExistingScene },
  {
    area: "Scene file",
    name: "duplicate a scene: same devices, folder, labels, area, switches nothing (0.16.3)",
    run: checkSceneDuplicate,
  },
];

async function checkEntryKinds(context) {
  const entries = await context.app.ok("GET", "/api/entries");
  const counts = Object.groupBy(entries, (entry) => entry.kind);
  const summary = Object.entries(counts).map(([kind, list]) => `${kind} ${list.length}`);
  const automationCount = Object.keys(TEST_DATA.automations).length;

  assert(counts.automation?.length === automationCount, `automations: ${summary.join(", ")}`);
  assert(counts.script && counts.scene && counts.helper, `missing kinds: ${summary.join(", ")}`);
  return summary.join(", ");
}

async function checkCatalog(context, language) {
  // Every part has entries, and they have names
  const catalog = await context.app.ok("GET", `/api/editor/catalog?lang=${language}`);
  const entries = CATALOG_PARTS.flatMap((part) => Object.entries(catalog[part] ?? {}));
  const counts = CATALOG_PARTS.map((part) => `${part} ${Object.keys(catalog[part] ?? {}).length}`);
  const unnamed = entries.filter(([key, entry]) => entry.name === key || RAW_NAME.test(entry.name));
  const unnamedKeys = unnamed.map(([key]) => key);

  for (const part of CATALOG_PARTS) {
    const isEmpty = Object.keys(catalog[part] ?? {}).length === 0;
    assert(!isEmpty || PART_SINCE[part], counts.join(", "));
    if (isEmpty) {
      context.leftOut.add(`${part} in the block catalog (${language})`, PART_SINCE[part]);
    }
  }
  assert(unnamed.length === 0, `without a name: ${unnamedKeys.join(", ")}`);

  // A script is its own action, named by its alias
  const scriptName = catalog.actions[`script.${TEST_DATA.script.key}`]?.name;
  assert(scriptName === TEST_DATA.script.name, `the script is called "${scriptName}"`);

  checkOptions(entries);
  checkBehaviors({ entries, language, leftOut: context.leftOut });

  const turnOn = catalog.actions["light.turn_on"]?.name;
  return `${counts.join(", ")}; light.turn_on "${turnOn}"`;
}

const fieldsOf = (entries) =>
  entries.flatMap(([key, entry]) =>
    Object.entries(entry.fields).map(([name, field]) => ({ id: `${key}.${name}`, ...field })),
  );

/** What a select field offers to pick from has HA's words. */
function checkOptions(entries) {
  const selects = fieldsOf(entries).filter(({ selector }) => selector?.select?.translation_key);
  const hasWords = ({ selector }) => selector.select.options.every((option) => option.label);
  const wordless = selects.filter((field) => !hasWords(field)).map(({ id }) => id);
  assert(
    selects.length > 0 && wordless.length === 0,
    `options without words: ${wordless.join(", ")}`,
  );
}

/** The behaviors a field offers are ones the app knows; an older HA has no such field. */
function checkBehaviors({ entries, language, leftOut }) {
  const behaviors = fieldsOf(entries).filter(({ selector }) => selector?.automation_behavior);
  const isKnown = (field) =>
    BEHAVIORS[field.selector.automation_behavior.mode]?.includes(field.default);
  const unknown = behaviors.filter((field) => !isKnown(field)).map(({ id }) => id);
  assert(unknown.length === 0, `behaviors the app does not know: ${unknown.join(", ")}`);

  if (behaviors.length === 0) {
    leftOut.add(`behaviors in the block catalog (${language})`, SINCE.automationBehavior);
  }
}

async function checkStateWords(context) {
  // The words, in two languages
  const catalogIn = (language) => context.app.ok("GET", `/api/editor/catalog?lang=${language}`);
  const catalogs = [await catalogIn("de"), await catalogIn("en")];
  const [german, english] = catalogs.map(({ states }) => states);
  const [fanMode, fanModeEnglish] = catalogs.map(({ attributes }) => attributes.climate?.fan_mode);
  assert(fanMode && fanModeEnglish && fanMode !== fanModeEnglish, `fan_mode: "${fanMode}"`);
  const places = {
    "a domain": ["sun", "below_horizon"],
    "a device class": ["binary_sensor.motion", "on"],
    "an integration": ["demo.select.speed", "light_speed"],
    "an attribute": ["climate:hvac_action", "heating"],
  };
  for (const [what, [place, state]] of Object.entries(places)) {
    const [de, en] = [german[place]?.[state], english[place]?.[state]];
    assert(de && en && de !== en, `words of ${what} (${place}): "${de}", "${en}"`);
  }

  // Where those of an entity are, in the list of entities and in a flow
  const entities = await context.app.ok("GET", "/api/entities");
  const find = (entityId) => entities.find((entity) => entity.entityId === entityId);
  const withPlaces = entities.filter(({ statePlaces }) => statePlaces);
  const unknown = withPlaces.filter(({ statePlaces }) => statePlaces.length === 0);
  assert(
    isDeepStrictEqual(find("select.speed")?.statePlaces, ["demo.select.speed"]),
    `select.speed: ${JSON.stringify(find("select.speed")?.statePlaces)}`,
  );
  assert(unknown.length === 0, `empty places: ${unknown.length}`);

  const { deviceClass, entityId: sensorId } = find(context.motionSensor) ?? {};
  const flowId = await context.entityIdOf(TEST_DATA.automations.motion.name);
  const flow = await context.app.ok("GET", `/api/editor/flows/${flowId}`);
  const ofSensor = flow.statePlaces[sensorId] ?? [];
  assert(
    ofSensor.includes(`binary_sensor.${deviceClass}`),
    `${sensorId} in the flow: ${JSON.stringify(flow.statePlaces)}`,
  );

  // What a device lists for its attributes
  const modes = find("climate.ecobee")?.attributeValues?.fan_mode;
  assert(modes?.length > 0, "climate.ecobee lists no fan modes");

  // Which attributes an entity has
  const ids = "climate.ecobee,light.homeace_missing";
  const attributes = await context.app.ok("GET", `/api/entities/attributes?ids=${ids}`);
  assert(
    isDeepStrictEqual(Object.keys(attributes), ["climate.ecobee"]) &&
      attributes["climate.ecobee"].includes("fan_mode"),
    `attributes: ${JSON.stringify(attributes)}`,
  );

  return `${Object.keys(german).length} places; below_horizon "${german.sun.below_horizon}", fan_mode "${fanMode}"`;
}

async function checkUnchangedSave(context, { kind, key, name }) {
  // Read through the app, save it back unchanged
  const entityId = await context.entityIdOf(name);
  const flow = await context.app.ok("GET", `/api/editor/flows/${entityId}`);
  assert(flow.isEditable, "not editable");
  const haPath = `/api/config/${kind}/config/${key}`;
  const before = await context.haRest("GET", haPath);
  await context.app.ok("PUT", `/api/editor/flows/${entityId}`, { config: flow.config });
  await sleep(TIMING.settleMs);

  // HA's config file must be exactly the same
  const after = await context.haRest("GET", haPath);
  assert(isDeepStrictEqual(before, after), `HA config changed: ${JSON.stringify(after)}`);
  const keepsExclude = JSON.stringify(after).includes('"exclude"');

  return `keys ${Object.keys(flow.config).join("/")}${keepsExclude ? "; exclude kept" : ""}`;
}

async function checkValueChange(context) {
  const { motion } = TEST_DATA.automations;
  const { changed } = TEST_DATA.motionBrightness;
  const entityId = await context.entityIdOf(motion.name);
  const flow = await context.app.ok("GET", `/api/editor/flows/${entityId}`);
  const config = structuredClone(flow.config);
  config.actions[0].data.brightness_pct = changed;

  await context.app.ok("PUT", `/api/editor/flows/${entityId}`, { config });
  await sleep(TIMING.settleMs);
  const saved = await context.haRest("GET", `/api/config/automation/config/${motion.id}`);
  assert(saved.actions[0].data.brightness_pct === changed, JSON.stringify(saved.actions[0]));
}

async function checkCreateDelete(context) {
  const automation = await context.app.ok("POST", "/api/flows", {
    kind: FLOW_KIND.automation,
    name: "Check automation",
    categoryPath: "Check/New",
  });
  const script = await context.app.ok("POST", "/api/flows", {
    kind: FLOW_KIND.script,
    name: "Check script",
  });
  await context.app.ok("DELETE", `/api/flows/${automation.entityId}`);
  await context.app.ok("DELETE", `/api/flows/${script.entityId}`);
  await sleep(TIMING.switchMs);

  const entries = await context.app.ok("GET", "/api/entries");
  const created = [automation.entityId, script.entityId];
  const left = entries.filter((entry) => created.includes(entry.entityId));
  assert(left.length === 0, `still there: ${left.map((entry) => entry.entityId).join(", ")}`);
  return created.join(", ");
}

/** The blueprint automation as HA's own blueprint dialog stores it. */
async function createBlueprintAutomation(context) {
  const { id, name, path } = TEST_DATA.blueprint;
  const [light] = context.lights;
  await context.haRest("POST", `/api/config/automation/config/${id}`, {
    alias: name,
    description: "",
    use_blueprint: {
      path,
      input: { motion_entity: context.motionSensor, light_target: { entity_id: light } },
    },
  });
  // Longer than the app waits before its first compare (2 s): deleted sooner, it was never seen
  await sleep(TIMING.liveEventMs);
  return context.entityIdOf(name);
}

async function checkBlueprintReadOnly(context) {
  const { id, path } = TEST_DATA.blueprint;
  const entityId = await createBlueprintAutomation(context);

  // HA hands out the filled-in config; the app must still know it is a blueprint (0.15.1 B1)
  const flow = await context.app.ok("GET", `/api/editor/flows/${entityId}`);
  assert(flow.isEditable === false, "the editor offers the blueprint automation for editing");
  assert(flow.blueprint === path, `blueprint "${flow.blueprint}"`);

  const save = await context.app.request("PUT", `/api/editor/flows/${entityId}`, {
    config: flow.config,
  });
  assert(save.status === 400, `saving answered ${save.status} ${save.message}`);
  const stored = await context.haRest("GET", `/api/config/automation/config/${id}`);
  assert(stored.use_blueprint?.path === path, `stored: ${Object.keys(stored).join(",")}`);

  context.shared.blueprint = { entityId };
  return `${entityId}: read-only, saving ${save.status} ${save.message}`;
}

async function checkDeletedInHa(context) {
  const { id, path } = TEST_DATA.blueprint;
  // Stands alone: when the check before failed, it makes its own blueprint automation
  const entityId = context.shared.blueprint?.entityId ?? (await createBlueprintAutomation(context));

  // HA sends no reload when deleting, only "removed from the registry" (0.15.1 B3)
  await context.haRest("DELETE", `/api/config/automation/config/${id}`);
  await sleep(TIMING.liveEventMs);
  const trash = await context.app.ok("GET", "/api/versions/trash");
  const item = trash.find((entry) => entry.key === id);
  assert(item?.where === "outside", `trash: ${JSON.stringify(trash.map((entry) => entry.key))}`);

  const back = await context.app.ok("POST", `/api/versions/trash/automation/${id}/restore`, {});
  await sleep(TIMING.settleMs);
  const stored = await context.haRest("GET", `/api/config/automation/config/${id}`);
  assert(stored.use_blueprint?.path === path, `restored: ${Object.keys(stored).join(",")}`);
  await context.app.ok("DELETE", `/api/flows/${back.entityId}`);
  return `${entityId} in the trash at once, back as ${back.entityId} with its blueprint`;
}

const stateOf = async (context, entityId) =>
  (await context.haRest("GET", `/api/states/${entityId}`)).state;

async function checkSceneSave(context) {
  // A new scene gets the first light, set the other way round than it is now
  const [light] = context.lights;
  const { entityId } = await context.app.ok("POST", "/api/scenes", { name: "Check scene" });
  const stateBefore = await stateOf(context, light);
  const wanted = stateBefore === "on" ? { state: "off" } : { state: "on", brightness: 50 };
  await context.app.ok("PUT", `/api/scenes/${entityId}`, { entities: { [light]: wanted } });
  await sleep(TIMING.switchMs);

  // The light did not switch, the scene has the value
  const stateAfter = await stateOf(context, light);
  assert(stateAfter === stateBefore, `the light switched: ${stateBefore} → ${stateAfter}`);
  const scene = await context.app.ok("GET", `/api/scenes/${entityId}`);
  const device = scene.devices.find((item) => item.entityId === light);
  assert(device?.values?.state === wanted.state, JSON.stringify(scene.devices));

  context.shared.scene = { entityId, light, stateBefore, wanted };
  return `${entityId}: ${light} stays ${stateAfter}`;
}

async function checkScenePreview(context) {
  const { entityId, light, stateBefore, wanted } = context.shared.scene ?? {};
  assert(entityId, "no scene from the check before");

  await context.app.ok("POST", `/api/scenes/${entityId}/preview`, {
    entities: { [light]: wanted },
  });
  await sleep(TIMING.switchMs);
  const inPreview = await stateOf(context, light);
  assert(inPreview === wanted.state, `preview shows ${inPreview}`);

  await context.app.ok("POST", `/api/scenes/${entityId}/restore`, {});
  await sleep(TIMING.switchMs);
  const restored = await stateOf(context, light);
  assert(restored === stateBefore, `after restore ${restored} instead of ${stateBefore}`);
  return `${stateBefore} → preview ${inPreview} → back ${restored}`;
}

async function checkExistingScene(context) {
  const entityId = await context.entityIdOf(TEST_DATA.scene.name);
  const scene = await context.app.ok("GET", `/api/scenes/${entityId}`);
  const values = scene.devices.map(
    (device) => `${device.entityId}=${JSON.stringify(device.values)}`,
  );

  assert(scene.isEditable && scene.devices.length > 0, JSON.stringify(scene));
  return values.join("; ");
}

async function checkSceneDuplicate(context) {
  // The existing scene gets a folder, the test label and an area first, like a scene in use
  const entityId = await context.entityIdOf(TEST_DATA.scene.name);
  const labels = await context.app.ok("GET", "/api/labels");
  const label = labels.find((item) => item.name === TEST_DATA.label);
  const [area] = await context.app.ok("GET", "/api/areas");
  assert(label && area, `label ${label?.labelId}, area ${area?.areaId}`);
  const before = (await context.app.ok("GET", "/api/entries")).find(
    (item) => item.entityId === entityId,
  );
  await context.app.ok("POST", `/api/entries/${entityId}/move`, { categoryPath: "Check/Scenes" });
  await context.app.ok("PATCH", `/api/entries/${entityId}`, {
    labelIds: [label.labelId],
    areaId: area.areaId,
  });
  const lightsBefore = await Promise.all(context.lights.map((light) => stateOf(context, light)));

  const copyName = `${TEST_DATA.scene.name} (copy)`;
  const copy = await context.app.ok("POST", `/api/entries/${entityId}/duplicate`, {
    name: copyName,
  });
  await sleep(TIMING.switchMs);

  // HA has a second scene with the same devices and values, sorted like the original
  const original = await context.app.ok("GET", `/api/scenes/${entityId}`);
  const copied = await context.app.ok("GET", `/api/scenes/${copy.entityId}`);
  const valuesOf = (scene) =>
    JSON.stringify(scene.devices.map((device) => [device.entityId, device.values]).sort());
  assert(copy.entityId !== entityId && copied.isEditable, JSON.stringify(copy));
  assert(valuesOf(copied) === valuesOf(original), `devices: ${valuesOf(copied)}`);
  const entries = await context.app.ok("GET", "/api/entries");
  const entry = entries.find((item) => item.entityId === copy.entityId);
  const hasLabel = entry?.labels.some((item) => item.labelId === label.labelId);
  assert(
    entry?.name === copyName &&
      entry.categoryPath === "Check/Scenes" &&
      hasLabel &&
      entry.area?.areaId === area.areaId,
    JSON.stringify(entry),
  );

  // Copying switched nothing
  const lightsAfter = await Promise.all(context.lights.map((light) => stateOf(context, light)));
  assert(lightsAfter.join() === lightsBefore.join(), `lights ${lightsBefore} → ${lightsAfter}`);

  // Tidy up: the copy goes, the original is as it was
  await context.app.ok("DELETE", `/api/scenes/${copy.entityId}`);
  await context.app.ok("POST", `/api/entries/${entityId}/move`, {
    categoryPath: before?.categoryPath ?? null,
  });
  await context.app.ok("PATCH", `/api/entries/${entityId}`, {
    labelIds: (before?.labels ?? []).map((item) => item.labelId),
    areaId: before?.area?.areaId ?? null,
  });
  return `${copy.entityId}: ${copied.devices.length} devices, folder, label, area; lights unchanged`;
}
