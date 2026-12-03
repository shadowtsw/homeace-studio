// Checks for group helpers, which HomeAce Studio writes through HA's config entry dialogs: the row
// "Writing config entries" of docs/ha-compatibility.md.
//
// A group that contains itself is never built here: the refusal is checked with the other group
// disabled, so even an app that wrongly saved it would leave HA nothing to follow.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

const GROUP_DOMAIN = "group";
const OPTIONS_FLOW = "/api/config/config_entries/options/flow";
const CREATE_FLOW = "/api/config/config_entries/flow";
/** Kinds every HA since 2025.8 offers; 2026.11 added calendar and valve. */
const KINDS_SINCE_2025_8 = 11;

export const GROUP_CHECKS = [
  {
    area: "Writing config entries",
    name: "group helper: kinds, create with hidden members, read back",
    run: checkCreate,
  },
  {
    area: "Writing config entries",
    name: "group helper: the types of a sensor group are those of HA's own form, in its order",
    run: checkSensorTypes,
  },
  {
    area: "Writing config entries",
    name: "group helper: change; nothing changed saves nothing; what the user hid stays hidden",
    run: checkChange,
  },
  {
    area: "Writing config entries",
    name: "group helper: renaming a member writes the new ID into the group",
    run: checkRenameMember,
  },
  {
    area: "Writing config entries",
    name: "group helper: a group in itself is refused and nothing is saved",
    run: checkRefusal,
  },
  {
    area: "Writing config entries",
    name: "group helper: copy and delete, members shown as before",
    run: checkCopyDelete,
  },
];

async function registryOf(context, entityId) {
  const registry = await context.socket.call("config/entity_registry/list");
  return registry.find((entry) => entry.entity_id === entityId);
}

async function groupEntries(context) {
  return context.socket.call("config_entries/get", { domain: GROUP_DOMAIN });
}

/** What HA has stored for a group, read through its own options dialog (closed again). */
async function storedOptions(context, entityId) {
  const entryId = (await registryOf(context, entityId))?.config_entry_id;
  const form = await context.haRest("POST", OPTIONS_FLOW, { handler: entryId });
  await context.haRest("DELETE", `${OPTIONS_FLOW}/${form.flow_id}`);

  return Object.fromEntries(
    form.data_schema.map((field) => [field.name, field.description?.suggested_value ?? field.default]),
  );
}

async function checkCreate(context) {
  const [first, second] = context.lights;
  assert(second, `two lights needed, HA has ${context.lights.length}`);

  const kinds = await context.app.ok("GET", "/api/helpers/groups/kinds");
  assert(kinds.length >= KINDS_SINCE_2025_8 && kinds.includes("light"), `kinds: ${kinds.join(", ")}`);

  // The user hid the second light; HA's save overwrites that, the app puts it back
  await context.socket.call("config/entity_registry/update", { entity_id: second, hidden_by: "user" });
  const { entityId } = await context.app.ok("POST", "/api/helpers/groups", {
    kind: "light",
    name: "Check light group",
    settings: { members: [first, second], hideMembers: true },
  });
  await sleep(TIMING.settleMs);

  const view = await context.app.ok("GET", `/api/helpers/${entityId}/group`);
  const state = (await context.haRest("GET", `/api/states/${entityId}`)).attributes.entity_id;
  const hidden = [(await registryOf(context, first))?.hidden_by, (await registryOf(context, second))?.hidden_by];

  assert(view.kind === "light" && view.settings.hideMembers === true, JSON.stringify(view));
  assert(JSON.stringify(state) === JSON.stringify([first, second]), `state lists ${JSON.stringify(state)}`);
  assert(hidden[0] === "integration" && hidden[1] === "user", `hidden_by: ${hidden.join(", ")}`);
  context.shared.lightGroup = entityId;

  return `${kinds.length} kinds; ${entityId} with ${first}, ${second}; hidden_by ${hidden.join("/")}`;
}

/** The types HA's own form for a new sensor group offers, read directly (the dialog is closed again). */
async function haSensorTypes(context) {
  const menu = await context.haRest("POST", CREATE_FLOW, { handler: GROUP_DOMAIN });
  try {
    const form = await context.haRest("POST", `${CREATE_FLOW}/${menu.flow_id}`, { next_step_id: "sensor" });
    const options = form.data_schema.find((field) => field.name === "type")?.selector?.select?.options ?? [];
    return options.map((option) => (typeof option === "string" ? option : option.value));
  } finally {
    await context.haRest("DELETE", `${CREATE_FLOW}/${menu.flow_id}`).catch(() => {});
  }
}

async function checkSensorTypes(context) {
  const [fromApp, fromHa] = [await context.app.ok("GET", "/api/helpers/groups/sensor-types"), await haSensorTypes(context)];

  // The app offers exactly HA's types in HA's order (a type the app does not know yet would be missing: red)
  assert(JSON.stringify(fromApp) === JSON.stringify(fromHa), `app ${fromApp.join(", ")} / HA ${fromHa.join(", ")}`);
  assert(fromApp.length >= 9 && fromApp.includes("sum"), `types: ${fromApp.join(", ")}`);
  const flows = await context.socket.call("config_entries/flow/progress");
  assert(!flows.some((flow) => flow.handler === GROUP_DOMAIN), "a group dialog stayed open");

  return `${fromApp.length} types: ${fromApp.join(", ")}`;
}

async function checkChange(context) {
  const group = context.shared.lightGroup;
  assert(group, "no group from the check before");
  const [first, second] = context.lights;
  const entryOf = async () =>
    (await groupEntries(context)).find((entry) => entry.title === "Check light group");

  // Nothing changed: HA's entry stays as it was
  const before = await entryOf();
  const { settings } = await context.app.ok("GET", `/api/helpers/${group}/group`);
  await context.app.ok("PUT", `/api/helpers/${group}/group`, { settings });
  const unchanged = await entryOf();
  const hasStamp = before?.modified_at !== undefined;
  assert(!hasStamp || unchanged.modified_at === before.modified_at, "saved although nothing changed");

  await context.app.ok("PUT", `/api/helpers/${group}/group`, {
    settings: { hideMembers: false, all: true },
  });
  await sleep(TIMING.settleMs);
  const stored = await storedOptions(context, group);
  const hidden = [(await registryOf(context, first))?.hidden_by, (await registryOf(context, second))?.hidden_by];

  assert(stored.all === true && stored.hide_members === false, JSON.stringify(stored));
  assert(JSON.stringify(stored.entities) === JSON.stringify([first, second]), JSON.stringify(stored));
  assert(hidden[0] === null && hidden[1] === "user", `hidden_by: ${hidden.join(", ")}`);

  return `stored ${JSON.stringify(stored)}; hidden_by ${hidden.join("/")}${hasStamp ? "" : " (HA has no modified_at)"}`;
}

async function checkRenameMember(context) {
  // A number helper in a sum group: the helper is an entry, so the app can rename it
  const number = await context.app.ok("POST", "/api/helpers", {
    type: "input_number",
    name: "Check group member",
    settings: { min: 0, max: 10 },
  });
  const { entityId: group } = await context.app.ok("POST", "/api/helpers/groups", {
    kind: "sensor",
    name: "Check sum group",
    settings: { members: [number.entityId], type: "sum" },
  });
  const renamed = `${number.entityId}_renamed`;

  const result = await context.app.ok("POST", `/api/entries/${number.entityId}/rename`, {
    newEntityId: renamed,
    withReferences: true,
  });
  await sleep(TIMING.settleMs);
  const stored = await storedOptions(context, group);

  assert(
    result.updated.some((item) => item.entityId === group),
    `not updated: ${JSON.stringify(result)}`,
  );
  assert(JSON.stringify(stored.entities) === JSON.stringify([renamed]), JSON.stringify(stored));
  context.shared.sumGroup = { group, member: renamed };

  return `${group} names ${renamed}`;
}

async function checkRefusal(context) {
  const outer = context.shared.lightGroup;
  assert(outer, "no group from the check before");

  // A second group, disabled before it gets the first one as a member: HA does not load it
  const { entityId: inner } = await context.app.ok("POST", "/api/helpers/groups", {
    kind: "light",
    name: "Check inner group",
    settings: { members: [] },
  });
  await context.socket.call("config/entity_registry/update", { entity_id: inner, disabled_by: "user" });
  await sleep(TIMING.settleMs);
  await context.app.ok("PUT", `/api/helpers/${inner}/group`, { settings: { members: [outer] } });

  const before = await storedOptions(context, outer);
  const answer = await context.app.request("PUT", `/api/helpers/${outer}/group`, {
    settings: { members: [...before.entities, inner] },
  });
  const after = await storedOptions(context, outer);

  assert(answer.status === 400 && answer.message === "GROUP_CONTAINS_ITSELF", JSON.stringify(answer));
  assert(JSON.stringify(after.entities) === JSON.stringify(before.entities), JSON.stringify(after));
  context.shared.innerGroup = inner;

  return `${answer.message}: ${answer.data?.params?.path ?? JSON.stringify(answer.data)}`;
}

async function checkCopyDelete(context) {
  const group = context.shared.lightGroup;
  assert(group, "no group from the check before");
  const [first, second] = context.lights;

  const copy = await context.app.ok("POST", `/api/entries/${group}/duplicate`, {
    name: "Check light group copy",
  });
  const [original, copied] = await Promise.all([
    context.app.ok("GET", `/api/helpers/${group}/group`),
    context.app.ok("GET", `/api/helpers/${copy.entityId}/group`),
  ]);
  assert(JSON.stringify(copied.settings) === JSON.stringify(original.settings), JSON.stringify(copied));
  assert(copy.leftOutMembers === 0, JSON.stringify(copy));

  // Hide the members by the copy, then delete it: what the user hid stays, the rest is shown again
  await context.app.ok("PUT", `/api/helpers/${copy.entityId}/group`, { settings: { hideMembers: true } });
  await context.app.ok("DELETE", `/api/helpers/${copy.entityId}`);
  await sleep(TIMING.settleMs);
  const hidden = [(await registryOf(context, first))?.hidden_by, (await registryOf(context, second))?.hidden_by];
  assert(hidden[0] === null && hidden[1] === "user", `after delete hidden_by: ${hidden.join(", ")}`);

  // Clean up: the groups of these checks, the number helper, the user's hiding
  for (const entityId of [context.shared.innerGroup, context.shared.sumGroup?.group, group]) {
    if (entityId) await context.app.ok("DELETE", `/api/helpers/${entityId}`);
  }
  if (context.shared.sumGroup) {
    await context.app.ok("DELETE", `/api/helpers/${context.shared.sumGroup.member}`);
  }
  await context.socket.call("config/entity_registry/update", { entity_id: second, hidden_by: null });
  const left = await groupEntries(context);
  const ours = left.filter((entry) => entry.title.startsWith("Check "));
  assert(ours.length === 0, `left over: ${ours.map((entry) => entry.title).join(", ")}`);

  return `copy ${copy.entityId} like ${group}; deleted all; hidden_by ${hidden.join("/")}`;
}
