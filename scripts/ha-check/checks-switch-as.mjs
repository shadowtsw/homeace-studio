// Checks for "Schalter als …" (0.17 P4): HA's own helper switch_as_x, created and deleted through HA's
// config entry dialog like group helpers (the row "Writing config entries (Schalter als …)" of
// docs/ha-compatibility.md). Everything made here is deleted again; a switch hidden here is shown again.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

const HANDLER = "switch_as_x";
const CREATE = "/api/helpers/switch-as";

export const SWITCH_AS_CHECKS = [
  {
    area: "Writing config entries (Schalter als …)",
    name: "Schalter als …: a cover with invert; HA hides the switch, the cover names it and follows it inverted",
    run: checkCreate,
  },
  {
    area: "Writing config entries (Schalter als …)",
    name: "Schalter als …: refused twice, invert on a light, not a switch; nothing made, no dialog left open",
    run: checkRefused,
  },
  {
    area: "Writing config entries (Schalter als …)",
    name: "Schalter als …: delete shows the switch again; one the user hid stays hidden",
    run: checkDelete,
  },
];

async function registry(context) {
  return context.socket.call("config/entity_registry/list");
}

async function registryOf(context, entityId) {
  return (await registry(context)).find(
    (entry) => entry.entity_id === entityId,
  );
}

const ownEntries = (context) =>
  context.socket.call("config_entries/get", { domain: HANDLER });

async function stateOf(context, entityId) {
  return (await context.haRest("GET", `/api/states/${entityId}`)).state;
}

/** A switch of HA's demo integration that is in the registry, enabled, shown and not wrapped yet. */
async function freeSwitch(context) {
  const entries = await registry(context);
  const wrapped = new Set(
    entries.map((entry) => entry.options?.[HANDLER]?.entity_id).filter(Boolean),
  );
  const found = entries.find(
    (entry) =>
      entry.entity_id.startsWith("switch.") &&
      entry.disabled_by === null &&
      entry.hidden_by === null &&
      !wrapped.has(entry.entity_id),
  );
  assert(found, "the demo integration brought no free switch");
  return found.entity_id;
}

async function noDialogOpen(context) {
  const flows = await context.socket.call("config_entries/flow/progress");
  assert(
    !flows.some((flow) => flow.handler === HANDLER),
    "a dialog of switch_as_x stayed open",
  );
}

async function switchTo(context, switchId, service) {
  await context.haRest("POST", `/api/services/switch/${service}`, {
    entity_id: switchId,
  });
  await sleep(TIMING.switchMs);
}

async function checkCreate(context) {
  const switchId = await freeSwitch(context);
  const before = (await ownEntries(context)).length;

  const { entityId } = await context.app.ok("POST", CREATE, {
    switchId,
    kind: "cover",
    invert: true,
  });
  context.shared.switchAs = { switchId, entityId };
  assert(entityId.startsWith("cover."), `made ${entityId}`);
  await sleep(TIMING.settleMs);
  await noDialogOpen(context);

  const made = await registryOf(context, entityId);
  assert(made?.platform === HANDLER, `platform ${made?.platform}`);
  assert(
    made.unique_id === made.config_entry_id,
    "the cover's unique_id is not its config entry",
  );
  assert(
    made.options?.[HANDLER]?.entity_id === switchId,
    JSON.stringify(made.options?.[HANDLER]),
  );
  assert(made.options[HANDLER].invert === true, "HA did not store invert");
  assert(
    (await ownEntries(context)).length === before + 1,
    "not exactly one new config entry",
  );
  assert(
    (await registryOf(context, switchId)).hidden_by === "integration",
    "HA did not hide the switch",
  );

  // The app's list knows the link
  const entry = (await context.app.ok("GET", "/api/entries")).find(
    (item) => item.entityId === entityId,
  );
  assert(
    entry?.switchAs?.switchId === switchId && entry.switchAs.invert === true,
    JSON.stringify(entry?.switchAs),
  );
  assert(entry.kind === "helper", `kind ${entry.kind}`);

  // Inverted: the switch on means closed, off means open (what the dialog says)
  await switchTo(context, switchId, "turn_on");
  const whenOn = await stateOf(context, entityId);
  await switchTo(context, switchId, "turn_off");
  const whenOff = await stateOf(context, entityId);
  assert(
    whenOn === "closed" && whenOff === "open",
    `on → ${whenOn}, off → ${whenOff}`,
  );

  return `${switchId} → ${entityId}, hidden by HA, on → ${whenOn}, off → ${whenOff}`;
}

async function checkRefused(context) {
  const made = context.shared.switchAs;
  assert(made, "no helper from the check before");
  const before = (await ownEntries(context)).length;
  const other = await freeSwitch(context);

  const twice = await context.app.request("POST", CREATE, {
    switchId: made.switchId,
    kind: "light",
    invert: false,
  });
  assert(
    twice.status === 400 && twice.message === "SWITCH_AS_ALREADY",
    `${twice.status} ${twice.message}`,
  );
  const invert = await context.app.request("POST", CREATE, {
    switchId: other,
    kind: "light",
    invert: true,
  });
  assert(
    invert.status === 400 && invert.message === "SWITCH_AS_NO_INVERT",
    `${invert.status} ${invert.message}`,
  );
  const [light] = context.lights;
  const foreign = await context.app.request("POST", CREATE, {
    switchId: light,
    kind: "light",
    invert: false,
  });
  assert(
    foreign.status === 400 && foreign.message === "VALIDATION_FAILED",
    `${foreign.status} ${foreign.message}`,
  );

  assert((await ownEntries(context)).length === before, "something was made");
  assert(
    (await registryOf(context, other)).hidden_by === null,
    `${other} got hidden`,
  );
  await noDialogOpen(context);

  return `SWITCH_AS_ALREADY, SWITCH_AS_NO_INVERT, VALIDATION_FAILED; ${other} untouched`;
}

async function checkDelete(context) {
  const made = context.shared.switchAs;
  assert(made, "no helper from the check before");
  const before = (await ownEntries(context)).length;

  const gone = await context.app.request(
    "DELETE",
    `/api/helpers/${made.entityId}`,
  );
  assert(gone.message === "HELPER_DELETED", `${gone.status} ${gone.message}`);
  await sleep(TIMING.settleMs);
  assert(
    (await ownEntries(context)).length === before - 1,
    "the config entry is still there",
  );
  assert(
    !(await registryOf(context, made.entityId)),
    `${made.entityId} is still there`,
  );
  assert(
    (await registryOf(context, made.switchId)).hidden_by === null,
    "HA did not show the switch again",
  );

  // Hidden by the user before: stays hidden after the helper is gone
  await context.socket.call("config/entity_registry/update", {
    entity_id: made.switchId,
    hidden_by: "user",
  });
  try {
    const light = await context.app.ok("POST", CREATE, {
      switchId: made.switchId,
      kind: "light",
      invert: false,
    });
    await sleep(TIMING.settleMs);
    const removed = await context.app.request(
      "DELETE",
      `/api/helpers/${light.entityId}`,
    );
    assert(
      removed.message === "HELPER_DELETED",
      `${removed.status} ${removed.message}`,
    );
    await sleep(TIMING.settleMs);
    assert(
      (await registryOf(context, made.switchId)).hidden_by === "user",
      "the user's hiding was undone",
    );
  } finally {
    await context.socket.call("config/entity_registry/update", {
      entity_id: made.switchId,
      hidden_by: null,
    });
  }

  // Not a "Schalter als …" helper: the same delete refuses
  const [light] = context.lights;
  const refused = await context.app.request("DELETE", `/api/helpers/${light}`);
  assert(
    refused.status === 400 || refused.status === 404,
    `deleting ${light}: ${refused.status} ${refused.message}`,
  );
  assert(await registryOf(context, light), `${light} is gone`);

  return `${made.entityId} deleted, ${made.switchId} shown again; hidden by the user stays hidden; ${light} refused (${refused.message})`;
}
