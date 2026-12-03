// Checks for folders, helpers, the registries, devices, run history and live updates: the 🔴 and 🟠
// rows of docs/ha-compatibility.md that do not belong to flows and scenes.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TEST_DATA, TIMING } from "./constants.mjs";

const ENTITY_FOLDER_SCOPE = "homeace_entities";
const AREA_SOURCE_USES = "uses";

export const HOME_CHECKS = [
  {
    area: "Own category scope",
    name: "entity into a folder and out again",
    run: checkEntityFolder,
  },
  {
    area: "Entitäten einsortieren",
    name: "data: integration names, technical entities",
    run: checkSortingData,
  },
  { area: "Helpers", name: "change max, the other fields stay", run: checkHelperSettings },
  { area: "Helpers", name: "create, duplicate, delete", run: checkHelperCopy },
  { area: "Entity registry", name: "created_at, a new helper is not unused", run: checkCreatedAt },
  { area: "Entity registry", name: "name, icon, alias", run: checkEntryEdit },
  {
    area: "Entity registry",
    name: "rename an entity ID with its references",
    run: checkEntityRename,
  },
  {
    area: "Categories, labels, areas",
    name: "folder: move in, rename, move out",
    run: checkFolders,
  },
  {
    area: "Categories, labels, areas",
    name: "label: create, change, delete, usage",
    run: checkLabels,
  },
  { area: "Categories, labels, areas", name: "area: create, change, delete", run: checkAreas },
  { area: "Floors", name: "floors by name", run: checkFloors },
  { area: "Tags", name: "a tag by its name, and nothing else about it", run: checkTags },
  { area: "Device blocks", name: "devices by name, HA's words for them", run: checkDeviceBlocks },
  {
    area: "Devices, config entries",
    name: "area from the device in the area view",
    run: checkDeviceArea,
  },
  { area: "Run history", name: "run by hand: history says so", run: checkRunHistory },
  { area: "Run history", name: "keep more runs (stored_traces)", run: checkStoredTraces },
  {
    area: "Run history",
    name: "a failed run is in the check-up, a good one takes it out",
    run: checkFailedRun,
  },
  { area: "Live updates", name: "rename in HA, event in the app", run: checkLiveUpdate },
  { area: "Dependencies", name: "who uses the first light", run: checkDependencies },
  {
    area: "Groups",
    name: "a helper that is only in a group helper: references and dependencies name the group",
    run: checkGroups,
  },
  { area: "Dashboard resources", name: "lovelace/resources without an error", run: checkResources },
  {
    area: "HA's own pages",
    name: "an automation, a script and a scene lead to what HA has stored, a helper to none",
    run: checkHaPages,
  },
];

async function checkEntityFolder(context) {
  const path = "Check/Sensors";
  await context.app.ok("POST", `/api/entities/${context.sensor}/move`, { categoryPath: path });
  await sleep(TIMING.settleMs);
  const entities = await context.app.ok("GET", "/api/entities");
  const moved = entities.find((entity) => entity.entityId === context.sensor);
  const categories = await context.socket.call("config/category_registry/list", {
    scope: ENTITY_FOLDER_SCOPE,
  });

  assert(moved?.categoryPath === path, `folder: ${moved?.categoryPath}`);
  assert(
    categories.some((category) => category.name === path),
    "no category in HA",
  );
  await context.app.ok("POST", `/api/entities/${context.sensor}/move`, { categoryPath: null });
  return context.sensor;
}

async function checkSortingData(context) {
  const data = await context.app.ok("GET", "/api/entity-sorting");
  const technical = data.entities.filter((entity) => entity.entityCategory).length;
  const unnamed = data.entities.filter((entity) => !entity.name).length;
  const integrationCount = Object.keys(data.integrations ?? {}).length;

  assert(integrationCount > 0, "no integration names (manifest/list)");
  assert(unnamed === 0, `${unnamed} entities without a name`);
  return `${data.entities.length} entities, ${technical} technical, demo is "${data.integrations.demo}"`;
}

async function checkHelperSettings(context) {
  const { brightness, helpers } = TEST_DATA;
  const entityId = await context.entityIdOf(helpers.brightness);
  const { settings } = await context.app.ok("GET", `/api/helpers/${entityId}/settings`);
  await context.app.ok("PUT", `/api/helpers/${entityId}/settings`, {
    settings: { ...settings, max: brightness.changedMax },
  });

  const stored = await context.socket.call("input_number/list");
  const helper = stored.find((item) => item.name === helpers.brightness);
  const isKept = helper?.initial === brightness.initial && helper?.step === brightness.step;
  assert(helper?.max === brightness.changedMax && isKept, JSON.stringify(helper));
  return JSON.stringify(helper);
}

async function checkHelperCopy(context) {
  const created = await context.app.ok("POST", "/api/helpers", {
    type: "input_text",
    name: "Check text",
    settings: { max: 50 },
  });
  const original = await context.entityIdOf(TEST_DATA.helpers.brightness);
  const copyName = `${TEST_DATA.helpers.brightness} copy`;
  const copy = await context.app.ok("POST", `/api/entries/${original}/duplicate`, {
    name: copyName,
  });

  const stored = await context.socket.call("input_number/list");
  const copied = stored.find((item) => item.name === copyName);
  assert(copied?.max === TEST_DATA.brightness.changedMax, `copy: ${JSON.stringify(copied)}`);
  await context.app.ok("DELETE", `/api/helpers/${copy.entityId}`);

  context.shared.newHelper = created.entityId;
  return `${created.entityId}, copy ${copy.entityId}`;
}

async function checkCreatedAt(context) {
  const registry = await context.socket.call("config/entity_registry/list");
  const withCreatedAt = registry.filter((entry) => entry.created_at).length;
  const { findings } = await context.app.ok("GET", "/api/checkup");
  const isNewHelperReported = findings.some(
    (finding) => finding.entityId === context.shared.newHelper,
  );

  assert(
    withCreatedAt === registry.length,
    `${withCreatedAt} of ${registry.length} have created_at`,
  );
  assert(!isNewHelperReported, "the helper made a moment ago is reported");
  return `${registry.length} entries; check-up findings: ${findings.length}`;
}

async function checkEntryEdit(context) {
  const entityId = await context.entityIdOf(TEST_DATA.automations.ifThen.name);
  const alias = "Check alias";
  await context.app.ok("PATCH", `/api/entries/${entityId}`, {
    name: `${TEST_DATA.automations.ifThen.name} (renamed)`,
    icon: "mdi:test-tube",
    aliases: [alias],
  });

  const details = await context.app.ok("GET", `/api/entries/${entityId}/details`);
  const stored = await context.socket.call("config/entity_registry/get", { entity_id: entityId });
  assert(
    details.aliases.includes(alias) && stored.icon === "mdi:test-tube",
    JSON.stringify(stored),
  );
  return `aliases in HA ${JSON.stringify(stored.aliases)}`;
}

async function checkEntityRename(context) {
  const oldId = await context.entityIdOf(TEST_DATA.helpers.guest);
  const newId = `${oldId}_renamed`;
  const references = await context.app.ok("GET", `/api/entries/${oldId}/references`);
  const result = await context.app.ok("POST", `/api/entries/${oldId}/rename`, {
    newEntityId: newId,
    withReferences: true,
  });
  await sleep(TIMING.settleMs);

  const motionId = TEST_DATA.automations.motion.id;
  const config = JSON.stringify(
    await context.haRest("GET", `/api/config/automation/config/${motionId}`),
  );
  const isRewritten = config.includes(`"${newId}"`) && !config.includes(`"${oldId}"`);
  assert(isRewritten, `motion automation: ${config}`);
  return `${references.length} references, ${result.updated.length} updated, ${result.skipped.length} skipped`;
}

async function checkFolders(context) {
  const entityId = await context.entityIdOf(TEST_DATA.automations.oldSyntax.name);
  await context.app.ok("POST", `/api/entries/${entityId}/move`, { categoryPath: "Check/Flows" });
  await context.app.ok("POST", "/api/categories/rename", { from: "Check", to: "Checked" });
  await sleep(TIMING.settleMs);

  const entries = await context.app.ok("GET", "/api/entries");
  const entry = entries.find((item) => item.entityId === entityId);
  assert(entry?.categoryPath === "Checked/Flows", `folder: ${entry?.categoryPath}`);
  await context.app.ok("POST", `/api/entries/${entityId}/move`, { categoryPath: null });
}

async function checkLabels(context) {
  // Create, change and delete one
  const label = await context.app.ok("POST", "/api/labels", {
    name: "Check label",
    color: "indigo",
  });
  await context.app.ok("PATCH", `/api/labels/${label.labelId}`, {
    name: "Check label 2",
    color: null,
  });
  await context.app.ok("DELETE", `/api/labels/${label.labelId}`);

  // The test label names the flow that targets it
  const labels = await context.app.ok("GET", "/api/labels");
  const testLabel = labels.find((item) => item.name === TEST_DATA.label);
  const usage = await context.app.ok("GET", `/api/labels/${testLabel.labelId}/usage`);
  const targetNames = usage.flowsAsTarget.map((flow) => flow.name);
  assert(targetNames.includes(TEST_DATA.automations.floorOff.name), JSON.stringify(usage));
  return `"${TEST_DATA.label}": ${usage.entities} entities, target in ${targetNames.join(", ")}`;
}

async function checkAreas(context) {
  const area = await context.app.ok("POST", "/api/areas", { name: "Check area", icon: "mdi:bed" });
  await context.app.ok("PATCH", `/api/areas/${area.areaId}`, { name: "Check area 2", icon: null });
  await context.app.ok("DELETE", `/api/areas/${area.areaId}`);
  // Without an icon: HA refuses an icon of null when it creates an area (500 before 0.15.7)
  const bare = await context.app.ok("POST", "/api/areas", { name: "Check area bare", icon: null });
  assert(bare.icon === null, JSON.stringify(bare));
  await context.app.ok("DELETE", `/api/areas/${bare.areaId}`);
  return `${area.areaId}, ${bare.areaId}`;
}

async function checkFloors(context) {
  const floors = await context.app.ok("GET", "/api/floors");
  const names = floors.map((floor) => floor.name);

  assert(names.includes(TEST_DATA.floor), names.join(", "));
  return names.join(", ");
}

async function checkTags(context) {
  const { id } = await context.socket.call("tag/create", {
    tag_id: "check-tag",
    name: "Check tag",
  });
  const tags = await context.app.ok("GET", "/api/tags");
  await context.socket.call("tag/delete", { tag_id: id });
  const tag = tags.find((item) => item.tagId === id);
  const keys = Object.keys(tag ?? {}).join(", ");

  assert(tag?.name === "Check tag" && keys === "tagId, name", JSON.stringify(tags));
  return `${tag.name} (${keys})`;
}

async function checkDeviceBlocks(context) {
  const entityId = await context.entityIdOf(TEST_DATA.automations.moreBlocks.name);
  const flow = await context.app.ok("GET", `/api/editor/flows/${entityId}`);
  const devices = Object.values(flow.deviceNames ?? {});
  const entities = Object.entries(flow.deviceEntities ?? {});
  const words = await context.app.ok(
    "GET",
    "/api/editor/device-words?lang=de&domains=light,mobile_app",
  );
  const turnOn = words.light?.["action_type.turn_on"] ?? "";
  const ways = entities.map(([ref, id]) => `${ref.includes(".") ? "entity ID" : "registry ID"} → ${id}`);

  assert(devices.length === 1 && devices[0], `devices: ${JSON.stringify(flow.deviceNames)}`);
  assert(
    entities.length === 2 && entities.every(([, id]) => id?.startsWith("light.")),
    `entities: ${JSON.stringify(flow.deviceEntities)}`,
  );
  assert(turnOn.includes("{entity_name}") && "mobile_app" in words, JSON.stringify(words));
  return `${devices[0]}; ${ways.join(", ")}; "${turnOn}"`;
}

async function checkDeviceArea(context) {
  const motionId = await context.entityIdOf(TEST_DATA.automations.motion.name);
  const entryAreas = await context.app.ok("GET", "/api/entry-areas");
  const areas = entryAreas.find((item) => item.entityId === motionId)?.areas ?? [];
  const derived = areas.find((area) => area.name === TEST_DATA.livingRoom);
  const devices = await context.socket.call("config/device_registry/list");
  const children = devices.filter((device) => device.parent_device_id).length;

  assert(derived?.source === AREA_SOURCE_USES, `areas: ${JSON.stringify(areas)}`);
  return `"${TEST_DATA.automations.motion.name}" → ${derived.name}; ${devices.length} devices, ${children} children`;
}

async function checkRunHistory(context) {
  const automationId = await context.entityIdOf(TEST_DATA.automations.motion.name);
  const scriptId = await context.entityIdOf(TEST_DATA.script.name);
  await context.app.ok("POST", `/api/entries/${automationId}/run`);
  await context.app.ok("POST", `/api/entries/${scriptId}/run`);
  await sleep(TIMING.runMs);

  const automationRuns = (await context.app.ok("GET", `/api/traces/${automationId}`)).runs;
  const scriptRuns = (await context.app.ok("GET", `/api/traces/${scriptId}`)).runs;
  const [lastRun] = automationRuns;
  assert(lastRun && scriptRuns.length > 0, `runs: ${automationRuns.length} / ${scriptRuns.length}`);
  assert(lastRun.start.by === "user", `a run by hand counts as "${lastRun.start.by}"`);
  return `${lastRun.result}, steps ${lastRun.steps.map((step) => step.path).join(" ")}`;
}

async function checkStoredTraces(context) {
  const keep = 20;
  const automationId = await context.entityIdOf(TEST_DATA.automations.motion.name);
  await context.app.ok("PUT", `/api/traces/${automationId}/stored`, { count: keep });
  await sleep(TIMING.settleMs);

  const config = await context.haRest(
    "GET",
    `/api/config/automation/config/${TEST_DATA.automations.motion.id}`,
  );
  assert(config.trace?.stored_traces === keep, JSON.stringify(config.trace));
}

async function checkFailedRun(context) {
  const { key, name } = TEST_DATA.failingScript;
  const path = `/api/config/script/config/${key}`;
  const runWith = async (sequence) => {
    await context.haRest("POST", path, { alias: name, sequence });
    await sleep(TIMING.runMs);
    const entityId = await context.entityIdOf(name);
    // HA may answer with the script's own error; what counts is the run it keeps
    await context.app.request("POST", `/api/entries/${entityId}/run`);
  };
  const isListed = async () => {
    const { findings } = await context.app.ok("GET", "/api/checkup");
    return findings.some((finding) => finding.kind === "failed" && finding.name === name);
  };

  // An action HA does not have, then the repaired script
  await runWith([{ action: "light.not_there" }]);
  assert(await becomes(isListed, true), "the failed run is missing");
  await runWith([{ delay: 0 }]);
  assert(await becomes(isListed, false), "the failed run stays after a good one");
  await context.haRest("DELETE", path);
}

/** Asks again and again until `read` answers `expected`, as long as the check-up may be behind. */
async function becomes(read, expected) {
  const deadline = Date.now() + TIMING.checkupMs;

  while (Date.now() < deadline) {
    if ((await read()) === expected) return true;
    await sleep(TIMING.pollMs);
  }
  return false;
}

async function checkLiveUpdate(context) {
  // Listen to the app's events, then rename an entry directly in HA
  const entityId = await context.entityIdOf(TEST_DATA.automations.oldSyntax.name);
  const abort = new AbortController();
  const response = await fetch(`${context.appUrl}/api/events`, { signal: abort.signal });
  const changed = waitForText(response.body, "changed");
  await sleep(TIMING.settleMs);
  const newName = `${TEST_DATA.automations.oldSyntax.name} (live)`;
  await context.socket.call("config/entity_registry/update", {
    entity_id: entityId,
    name: newName,
  });

  // The app reports the change within a few seconds
  const timeout = sleep(TIMING.liveEventMs).then(() => false);
  const isReported = await Promise.race([changed, timeout]);
  abort.abort();
  assert(isReported, `no "changed" event within ${TIMING.liveEventMs / 1000} s`);
}

/** Resolves true once the stream contains `text`, false when it ends or is aborted first. */
async function waitForText(stream, text) {
  const decoder = new TextDecoder();
  let received = "";

  try {
    for await (const chunk of stream) {
      received += decoder.decode(chunk);
      if (received.includes(text)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function checkDependencies(context) {
  const [light] = context.lights;
  const { usedBy } = await context.app.ok("GET", `/api/dependencies/${light}`);
  const users = usedBy.map((user) => `${user.name} (${user.roles.join("/")})`);

  assert(usedBy.length >= 2, `used by: ${users.join(", ")}`);
  return users.join(", ");
}

async function checkGroups(context) {
  // A number helper that nothing but a group helper uses
  const { id } = await context.socket.call("input_number/create", {
    name: "Check number",
    min: 0,
    max: 10,
  });
  const number = `input_number.${id}`;
  const entryId = await createSumGroup(context, { name: "Check group", entities: [number] });
  await sleep(TIMING.settleMs);
  const registry = await context.socket.call("config/entity_registry/list");
  const group = registry.find((entry) => entry.config_entry_id === entryId)?.entity_id;
  const whoNamesIt = async () => {
    const references = await context.app.ok("GET", `/api/entries/${number}/references`);
    const { usedBy } = await context.app.ok("GET", `/api/dependencies/${number}`);
    return [references, usedBy].map((list) => list.some((item) => item.entityId === group));
  };

  const [isReferenced, isUser] = await whoNamesIt();
  assert(isReferenced && isUser, `${group}: references ${isReferenced}, used by ${isUser}`);

  // Disabled it shows no members; whether HA can tell then depends on its version
  await context.socket.call("config/entity_registry/update", {
    entity_id: group,
    disabled_by: "user",
  });
  await sleep(TIMING.settleMs);
  const related = await context.socket.call("search/related", {
    item_type: "entity",
    item_id: number,
  });
  const canHaTell = related.group?.includes(group) ?? false;
  const isNamed = await whoNamesIt();
  assert(
    isNamed.every((isThere) => isThere === canHaTell),
    `disabled: HA says ${canHaTell}, the app ${isNamed.join("/")}`,
  );

  await context.haRest("DELETE", `/api/config/config_entries/entry/${entryId}`);
  await context.socket.call("input_number/delete", { input_number_id: id });
  return `${number} in ${group}; disabled: ${canHaTell ? "named too" : "HA does not tell"}`;
}

/** Creates a sum group through HA's dialog and answers the ID of its config entry. */
async function createSumGroup(context, { name, entities }) {
  const start = "/api/config/config_entries/flow";
  const { flow_id: flowId } = await context.haRest("POST", start, { handler: "group" });
  await context.haRest("POST", `${start}/${flowId}`, { next_step_id: "sensor" });
  const values = { name, entities, type: "sum", hide_members: false };
  const { result } = await context.haRest("POST", `${start}/${flowId}`, values);

  return result.entry_id;
}

async function checkHaPages(context) {
  const entries = await context.app.ok("GET", "/api/entries");
  const pageOf = (name) => entries.find((entry) => entry.name === name)?.haPage;
  const pages = [
    pageOf(TEST_DATA.automations.motion.name),
    pageOf(TEST_DATA.script.name),
    pageOf(TEST_DATA.scene.name),
  ];

  for (const page of pages) {
    const [, kind, id] = /^\/config\/([a-z]+)\/edit\/(.+)$/.exec(page ?? "") ?? [];
    assert(id, `no page: ${pages.join(", ")}`);
    // HA answers 404 for an id it does not have
    await context.haRest("GET", `/api/config/${kind}/config/${id}`);
  }
  assert(pageOf(TEST_DATA.helpers.mode) === null, "a helper has a page");
  return pages.join(", ");
}

async function checkResources(context) {
  const resources = await context.app.ok("GET", "/api/icon-packs/resources");
  return JSON.stringify(resources);
}
