// Checks for own blueprints (0.17): what HomeAce Studio will write through HA's `blueprint/save`, done
// here straight against HA, so the row "Blueprint files" of docs/ha-compatibility.md is proven before
// the app writes anything. The versions of an own blueprint rest on it: the main file is always the
// newest; an older version that automations still run on becomes a normal blueprint file of its own
// (`<name>_v1.yaml`), and those automations keep running without HomeAce.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TEST_DATA, TIMING } from "./constants.mjs";
import { isOlderThan, SINCE } from "./older-ha.mjs";

const DOMAIN = "automation";
const { main, copy, onCopy, onMain } = TEST_DATA.ownBlueprint;

/** Version 1: one entity to switch on. Version 2 adds a required input, as the dummy's "Tür". */
const VERSION_1 = [
  "blueprint:",
  "  name: HA check light",
  "  description: Switches the chosen boolean on.",
  "  domain: automation",
  "  input:",
  "    target:",
  "      name: Target",
  "      selector:",
  "        entity:",
  "          filter:",
  "            domain: input_boolean",
  "triggers:",
  "  - trigger: event",
  "    event_type: homeace_ha_check_never",
  "actions:",
  "  - action: input_boolean.turn_on",
  "    target:",
  "      entity_id: !input target",
  "",
].join("\n");

const VERSION_2 = VERSION_1.replace(
  "  input:\n",
  "  input:\n    door:\n      name: Door\n      selector:\n        entity:\n",
);

const COPY_OF_VERSION_1 = VERSION_1.replace(
  "  name: HA check light\n",
  "  name: HA check light (Version 1)\n",
);

/** A text from outside, as the browser would hand it over: comments, a tag in the name. */
const IMPORTED = VERSION_1.replace(
  "  name: HA check light\n",
  "# from outside\n  name: HA check <b>import</b>\n",
);

export const BLUEPRINT_CHECKS = [
  {
    area: "Blueprint files",
    name: "app: inputs shown only when (visible) are taken, read back from HA, hidden ones run with their default",
    run: checkVisibleThroughApp,
  },
  {
    area: "Blueprint files",
    name: "app: check and import a text, read it as a recipe, make and change an automation from it",
    run: checkThroughApp,
  },
  {
    area: "Blueprint files",
    name: "app: own steps in a place and a YAML value; HA runs both, changed values drop the steps",
    run: checkSlotStepsThroughApp,
  },
  {
    area: "Blueprint files",
    name: "app: own blueprint, version 2 with one automation staying on a frozen copy, moved forward later",
    run: checkOwnThroughApp,
  },
  {
    area: "Blueprint files",
    name: "own blueprint: saved in the blueprint folder, listed at once; again only with allow_override",
    run: checkSave,
  },
  {
    area: "Blueprint files",
    name: "frozen copy _v1: the automation on it keeps running without HomeAce, new version needs its input",
    run: checkFrozenCopy,
  },
  {
    area: "Blueprint files",
    name: "app: a line break only HA's YAML knows (NEL) is refused raw and written as an escape",
    run: checkLineBreaks,
  },
  {
    area: "Blueprint files",
    name: "script onto another blueprint file: three saves, HA names the new file and the script runs",
    run: checkScriptMove,
  },
  {
    area: "Blueprint files",
    name: "app: a plain automation onto its own blueprint, a different one only on purpose, runs after",
    run: checkAdoptThroughApp,
  },
  {
    area: "Blueprint files",
    name: "app: a script and an automation in a run count as running (\"Läuft gerade\"), stopped ones not",
    run: checkRunning,
  },
  {
    area: "Blueprint files",
    name: "app: a device block without entity: the device field shows only devices of its integration (a phone of the mobile app); HA takes blueprint and automation",
    run: checkIntegrationFilter,
  },
];

/**
 * What "Blueprint daraus machen" writes for a device block without an entity (0.17, Demo-Fund 1):
 * the device field filtered by the block's integration, in HA's current form (`filter:`).
 */
const PHONE_BLUEPRINT = [
  "blueprint:",
  "  name: HA check phone",
  "  domain: automation",
  "  input:",
  "    phone:",
  "      name: Phone",
  "      selector:",
  "        device:",
  "          filter:",
  "            - integration: mobile_app",
  "triggers:",
  "  - trigger: event",
  "    event_type: homeace_ha_check_never",
  "actions:",
  "  - device_id: !input phone",
  "    domain: mobile_app",
  "    type: notify",
  "    message: HA check",
  "",
].join("\n");

/**
 * A phone of the mobile app (registered like the companion app does), a blueprint with a device field
 * filtered by `mobile_app`: the app reads the filter back, its device list has the phone under that
 * integration and no demo light, HA offers the phone's "notify" without an entity, and HA takes an
 * automation with the phone. Device triggers without an entity of other integrations in the test home
 * are named in the result.
 */
async function checkIntegrationFilter(context) {
  const path = "ha_check/phone_filter.yaml";
  const ref = `domain=${DOMAIN}&path=${encodeURIComponent(path)}`;
  let entryId = null;
  let entityId = null;
  try {
    await context.haRest("POST", "/api/mobile_app/registrations", {
      device_id: "homeace-ha-check-phone",
      app_id: "io.homeace.hacheck",
      app_name: "HA check",
      app_version: "1.0",
      device_name: "HA check phone",
      manufacturer: "HA check",
      model: "Phone",
      os_name: "Android",
      os_version: "14",
      supports_encryption: false,
      // Without push data HA offers no "notify" (lab 13.12.); nothing is ever sent there
      app_data: { push_token: "ha-check", push_url: "http://127.0.0.1:9/never" },
    });
    let phone;
    await becomes(async () => {
      const devices = await context.socket.call("config/device_registry/list");
      phone = devices.find((device) => device.name === "HA check phone");
      return Boolean(phone);
    });
    assert(phone, "HA made no device for the registered phone");
    const entries = await context.socket.call("config_entries/get", { domain: "mobile_app" });
    entryId = entries.find((entry) => phone.config_entries.includes(entry.entry_id))?.entry_id;
    assert(entryId, "the phone has no config entry of mobile_app");

    // HA's own action of the phone: integration as domain, no entity (named in the result only)
    const actions = await context.socket.call("device_automation/action/list", {
      device_id: phone.id,
    });
    const notify = actions.find((item) => item.type === "notify");
    const notifyWord = notify
      ? `notify with domain ${notify.domain}, ${notify.entity_id === undefined ? "no" : "an"} entity`
      : "no notify offered";

    // The app takes the blueprint and reads the filter back
    await context.app.ok("POST", "/api/blueprints/import", { text: PHONE_BLUEPRINT, path });
    const view = await context.app.ok("GET", `/api/blueprints/read?${ref}`);
    const selector = view.checked.recipe?.ingredients[0]?.selector;
    // The app adds its own defaults (`multiple: false`); the filter must come back as written
    assert(
      selector?.kind === "device" &&
        JSON.stringify(selector.options?.filter) ===
          JSON.stringify([{ integration: "mobile_app" }]),
      `read as ${JSON.stringify(selector)}`,
    );

    // The device field filters what the app lists: the phone under mobile_app, no demo light
    const listed = await context.app.ok("GET", "/api/devices");
    const fitting = listed.filter((device) => device.integrations.includes("mobile_app"));
    assert(
      fitting.length === 1 && fitting[0].deviceId === phone.id,
      `devices of mobile_app: ${JSON.stringify(fitting.map((device) => device.name))}`,
    );

    // HA takes an automation with the phone
    const created = await context.app.ok("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check phone",
      values: { phone: phone.id },
    });
    entityId = created.entityId;
    let state = null;
    await becomes(async () => {
      state = await stateOf(context, entityId).catch(() => null);
      return state === "on";
    });
    assert(state === "on", `the automation is ${state}`);

    const others = await deviceTriggersWithoutEntity(context, phone.id);
    return (
      `${path}: filter read back, ${listed.length} devices listed, only the phone under mobile_app, ` +
      `${notifyWord}, automation on; other device triggers without entity: ` +
      (others.length > 0 ? others.join(", ") : "none in the test home")
    );
  } finally {
    if (entityId) await context.app.request("DELETE", `/api/flows/${entityId}`);
    await sleep(TIMING.settleMs);
    await context.app.request("DELETE", `/api/blueprints?${ref}`);
    if (entryId) {
      await context
        .haRest("DELETE", `/api/config/config_entries/entry/${entryId}`)
        .catch(() => {});
    }
  }
}

/** "integration/type" of device triggers without an entity, of every device but `exceptId`. */
async function deviceTriggersWithoutEntity(context, exceptId) {
  const devices = await context.socket.call("config/device_registry/list");
  const found = new Set();
  for (const device of devices.filter((item) => item.id !== exceptId)) {
    const triggers = await context.socket
      .call("device_automation/trigger/list", { device_id: device.id })
      .catch(() => []);
    for (const trigger of triggers.filter((item) => item.entity_id === undefined)) {
      found.add(`${trigger.domain}/${trigger.type}`);
    }
  }
  return [...found];
}

/** A script blueprint with the same input as VERSION_1 (0.17 package 5). */
const SCRIPT_BLUEPRINT = [
  "blueprint:",
  "  name: HA check script",
  "  description: Switches the chosen boolean on.",
  "  domain: script",
  "  input:",
  "    target:",
  "      name: Target",
  "      selector:",
  "        entity:",
  "          filter:",
  "            domain: input_boolean",
  "sequence:",
  "  - action: input_boolean.turn_on",
  "    target:",
  "      entity_id: !input target",
  "",
].join("\n");

/** NEL (U+0085): a line break for HA's YAML, not for the yaml library the app reads with. */
const NEL = String.fromCharCode(0x85);
const DESCRIPTION = "  description: Switches the chosen boolean on.\n";

const save = (context, { path, yaml, allowOverride = false }) =>
  context.socket.call("blueprint/save", {
    domain: DOMAIN,
    path,
    yaml,
    ...(allowOverride ? { allow_override: true } : {}),
  });

const listed = async (context) =>
  context.socket.call("blueprint/list", { domain: DOMAIN });

/** Answers whether `run` was refused by HA, so a refusal can be a passing check. */
async function isRefused(run) {
  try {
    await run();
    return false;
  } catch {
    return true;
  }
}

async function checkSave(context) {
  await save(context, { path: main, yaml: VERSION_1 });
  const name = (await listed(context))[main]?.metadata?.name;
  assert(name === "HA check light", `listed as ${JSON.stringify(name)}`);

  // HA never overwrites by itself: the app asks first and then sends allow_override
  const isOverwriteRefused = await isRefused(() =>
    save(context, { path: main, yaml: VERSION_1 }),
  );
  assert(isOverwriteRefused, "a second save without allow_override was taken");
  await save(context, { path: main, yaml: VERSION_1, allowOverride: true });

  context.shared.ownBlueprint = { isSaved: true };
  return `${main}: listed, overwrite refused, taken with allow_override`;
}

async function checkThroughApp(context) {
  const path = TEST_DATA.importedBlueprint.path;
  const ref = `domain=${DOMAIN}&path=${encodeURIComponent(path)}`;

  // The check saves nothing and answers with a recipe, never with YAML
  const preview = await context.app.ok("POST", "/api/blueprints/check", {
    text: IMPORTED,
  });
  assert(
    preview.isOk && !("yaml" in preview),
    `check answered ${JSON.stringify(preview).slice(0, 200)}`,
  );
  const refused = await context.app.ok("POST", "/api/blueprints/check", {
    text: IMPORTED.replace(
      "event_type: homeace_ha_check_never",
      "event_type: !secret x",
    ),
  });
  assert(
    refused.isOk === false && refused.problems[0]?.code === "forbiddenTag",
    "a !secret got in",
  );

  const saved = await context.app.ok("POST", "/api/blueprints/import", {
    text: IMPORTED,
    path,
  });
  assert(
    saved.name === "HA check import",
    `saved as ${JSON.stringify(saved.name)}`,
  );
  const again = await context.app.request("POST", "/api/blueprints/import", {
    text: IMPORTED,
    path,
  });
  assert(
    again.status === 409,
    `a second import without allowOverride gave ${again.status}`,
  );

  const target = await createBoolean(context);
  const other = await createBoolean(context);
  let entityId = null;
  try {
    // HA reads what HomeAce wrote: the app reads it back through blueprint/substitute
    const view = await context.app.ok("GET", `/api/blueprints/read?${ref}`);
    const keys = view.checked.recipe?.ingredients.map((item) => item.key) ?? [];
    assert(
      view.checked.isOk && keys.join() === "target",
      `read as ${JSON.stringify(view.checked)}`,
    );

    // Made by the app: a plain HA blueprint automation, run by HA itself
    const missing = await context.app.request("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check imported",
      values: {},
    });
    assert(missing.status === 422, `a missing value gave ${missing.status}`);
    const created = await context.app.ok("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check imported",
      values: { target },
    });
    entityId = created.entityId;
    assert(
      created.warnings.length === 0,
      `warnings ${JSON.stringify(created.warnings)}`,
    );
    await runsAndSwitches(context, { entityId, target });

    // A4: new values; HA runs the automation with them
    await context.app.ok("PUT", `/api/blueprints/flows/${entityId}/values`, {
      values: { target: other },
    });
    await sleep(TIMING.settleMs);
    const values = await context.app.ok(
      "GET",
      `/api/blueprints/flows/${entityId}/values`,
    );
    assert(
      values.values.target === other,
      `stored values ${JSON.stringify(values)}`,
    );
    await runsAndSwitches(context, { entityId, target: other });

    const users = await context.app.ok("GET", `/api/blueprints/users?${ref}`);
    assert(users.length === 1, `the app names ${users.length} users`);
    const inUse = await context.app.request("DELETE", `/api/blueprints?${ref}`);
    assert(
      inUse.status === 409 && inUse.message === "BLUEPRINT_IN_USE",
      `delete in use: ${inUse.status}`,
    );
  } finally {
    if (entityId) await context.app.request("DELETE", `/api/flows/${entityId}`);
    await sleep(TIMING.settleMs);
    await context.app.request("DELETE", `/api/blueprints?${ref}`);
    for (const boolean of [target, other]) {
      const booleanId = boolean.slice("input_boolean.".length);
      await context.socket
        .call("input_boolean/delete", { input_boolean_id: booleanId })
        .catch(() => {});
    }
  }

  const listed = await context.app.ok("GET", "/api/blueprints");
  assert(
    !listed.some((item) => item.path === path),
    "the imported blueprint is still listed",
  );
  return `${path}: checked, imported once, read as a recipe, automation made and changed, delete refused in use, deleted`;
}

/**
 * `visible` (HA 2026.11, 0.17.0 test finding 2): "extra" is required, but shown only while "with_extra"
 * is on. The step switches "extra" on whenever HA hands it a value, so it shows what HA does with
 * the value of a hidden input.
 */
const VISIBLE_BLUEPRINT = [
  "blueprint:",
  "  name: HA check visible",
  "  description: Switches the target on, and the extra one only when it is shown.",
  "  domain: automation",
  "  input:",
  "    target:",
  "      name: Target",
  "      selector:",
  "        entity:",
  "          filter:",
  "            domain: input_boolean",
  "    extra_section:",
  "      name: Extra",
  "      input:",
  "        with_extra:",
  "          name: With extra",
  "          default: false",
  "          selector:",
  "            boolean: {}",
  "        extra:",
  "          name: Extra",
  "          visible:",
  "            field: with_extra",
  "            value: true",
  "          selector:",
  "            entity:",
  "              filter:",
  "                domain: input_boolean",
  "triggers:",
  "  - trigger: event",
  "    event_type: homeace_ha_check_never",
  "variables:",
  "  extra_id: !input extra",
  "actions:",
  "  - action: input_boolean.turn_on",
  "    target:",
  "      entity_id: !input target",
  "  - if:",
  "      - condition: template",
  "        value_template: \"{{ extra_id is string and extra_id != '' }}\"",
  "    then:",
  "      - action: input_boolean.turn_on",
  "        target:",
  "          entity_id: \"{{ extra_id }}\"",
  "",
].join("\n");

/**
 * The way of 0.17.0 test finding 2 on a real HA: the app takes a blueprint with `visible`, HA saves
 * and lists it, the app reads it back with the place of the hidden input (further marker rounds), a
 * required input HA hides does not block creating, and HA runs a hidden input with nothing, whatever
 * value is stored. Before HA 2026.11 HA refuses the file and the app says so.
 */
async function checkVisibleThroughApp(context) {
  const { path } = TEST_DATA.visibleBlueprint;
  const ref = `domain=${DOMAIN}&path=${encodeURIComponent(path)}`;
  const { version } = await context.socket.call("get_config");

  const preview = await context.app.ok("POST", "/api/blueprints/check", {
    text: VISIBLE_BLUEPRINT,
  });
  const extra = preview.recipe?.ingredients.find((item) => item.key === "extra");
  assert(
    preview.isOk && extra?.visible?.field === "with_extra",
    `check answered ${JSON.stringify(preview).slice(0, 300)}`,
  );

  if (isOlderThan(version, SINCE.blueprintVisible)) {
    const refused = await context.app.request("POST", "/api/blueprints/import", {
      text: VISIBLE_BLUEPRINT,
      path,
    });
    assert(refused.status >= 400, `HA ${version} took visible: ${refused.status}`);
    const listedNow = await context.app.ok("GET", "/api/blueprints");
    assert(!listedNow.some((item) => item.path === path), "a refused file is listed");
    return `HA ${version} refuses visible on save (${refused.status} ${refused.message}); the app checks it and says so`;
  }

  await context.app.ok("POST", "/api/blueprints/import", { text: VISIBLE_BLUEPRINT, path });
  const target = await createBoolean(context);
  const other = await createBoolean(context);
  let entityId = null;
  try {
    const row = (await context.app.ok("GET", "/api/blueprints")).find((item) => item.path === path);
    assert(row && row.error === null, `HA lists it as ${JSON.stringify(row)}`);

    // Read back through blueprint/substitute: "extra" is hidden with markers alone
    const view = await context.app.ok("GET", `/api/blueprints/read?${ref}`);
    // "extra" is read by a variable only: the recipe keeps that bridge with the ingredient, not in the flow
    const flow = JSON.stringify(view.checked.recipe?.flow ?? {});
    const extra = view.checked.recipe?.ingredients?.find((item) => item.key === "extra");
    const bridges = (extra?.bridges ?? []).map((bridge) => bridge.variable);
    assert(
      view.checked.isOk && bridges.includes("extra_id") && flow.includes('"!input":"target"'),
      `read back without the hidden place: ${JSON.stringify(extra?.bridges ?? null)} ${flow.slice(0, 200)}`,
    );

    // Hidden and required: creating is not blocked, HA runs it with nothing
    const created = await context.app.ok("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check visible",
      values: { target, extra: other },
    });
    entityId = created.entityId;
    await runsAndSwitches(context, { entityId, target });
    await sleep(TIMING.runMs);
    assert(
      (await stateOf(context, other)) === "off",
      `HA used the value of a hidden input: ${other} is ${await stateOf(context, other)}`,
    );

    // Shown now: required again, and HA uses the value
    const missing = await context.app.request("PUT", `/api/blueprints/flows/${entityId}/values`, {
      values: { target, with_extra: true },
    });
    assert(missing.status === 422, `a shown required input without value gave ${missing.status}`);
    await context.app.ok("PUT", `/api/blueprints/flows/${entityId}/values`, {
      values: { target, with_extra: true, extra: other },
    });
    await sleep(TIMING.settleMs);
    await runsAndSwitches(context, { entityId, target: other });
  } finally {
    if (entityId) await context.app.request("DELETE", `/api/flows/${entityId}`);
    await sleep(TIMING.settleMs);
    await context.app.request("DELETE", `/api/blueprints?${ref}`);
    for (const boolean of [target, other]) {
      await context.socket
        .call("input_boolean/delete", { input_boolean_id: boolean.slice("input_boolean.".length) })
        .catch(() => {});
    }
  }
  return `${path}: taken, listed by HA, read back with the hidden place, created with a hidden required input; HA ignored its value, then used it once shown`;
}

/** A place for own steps (`action` selector) and a target typed as YAML (`object`, 0.17 point 6). */
const SLOT_BLUEPRINT = [
  "blueprint:",
  "  name: HA check slot",
  "  description: Switches booleans on, the last ones through own words.",
  "  domain: automation",
  "  input:",
  "    target:",
  "      name: Target",
  "      selector:",
  "        entity:",
  "          filter:",
  "            domain: input_boolean",
  "    more:",
  "      name: More",
  "      default: {}",
  "      selector:",
  "        object: {}",
  "    after:",
  "      name: Afterwards",
  "      default: []",
  "      selector:",
  "        action: {}",
  "triggers:",
  "  - trigger: event",
  "    event_type: homeace_ha_check_never",
  "actions:",
  "  - action: input_boolean.turn_on",
  "    target:",
  "      entity_id: !input target",
  "  - action: input_boolean.turn_on",
  "    target: !input more",
  "  - sequence: !input after",
  "",
].join("\n");

/**
 * Point 6 on a real HA: the YAML value is read by the app's worker (a tag refused), the own steps go
 * through the values check (a text refused), and HA runs the blueprint automation with both: the
 * target, the YAML target and the own step switch their boolean on. Changing the values without the
 * steps leaves the third one off.
 */
async function checkSlotStepsThroughApp(context) {
  const { path } = TEST_DATA.slotBlueprint;
  const ref = `domain=${DOMAIN}&path=${encodeURIComponent(path)}`;
  const booleans = [];
  let entityId = null;
  try {
    for (let i = 0; i < 3; i++) booleans.push(await createBoolean(context));
    const [target, second, third] = booleans;

    const read = await context.app.ok("POST", "/api/blueprints/yaml-value", {
      text: `entity_id:\n  - ${second}\n`,
    });
    assert(
      read.isOk && JSON.stringify(read.value) === JSON.stringify({ entity_id: [second] }),
      `the YAML value was read as ${JSON.stringify(read)}`,
    );
    const tag = await context.app.ok("POST", "/api/blueprints/yaml-value", {
      text: "entity_id: !secret lamp\n",
    });
    assert(
      tag.isOk === false && tag.problems[0]?.code === "forbiddenTag",
      `a tag in a YAML value: ${JSON.stringify(tag)}`,
    );

    await context.app.ok("POST", "/api/blueprints/import", { text: SLOT_BLUEPRINT, path });
    const steps = [{ action: "input_boolean.turn_on", target: { entity_id: third } }];
    const notSteps = await context.app.request("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check slot",
      values: { target, more: read.value, after: "input_boolean.turn_on" },
    });
    assert(notSteps.status === 400, `a text as own steps gave ${notSteps.status}`);

    const created = await context.app.ok("POST", "/api/blueprints/flows", {
      domain: DOMAIN,
      path,
      name: "Check slot",
      values: { target, more: read.value, after: steps },
    });
    entityId = created.entityId;
    assert(created.warnings.length === 0, `warnings ${JSON.stringify(created.warnings)}`);
    const isOn = await becomes(async () => (await stateOf(context, entityId)) === "on");
    assert(isOn, `${entityId} is not on`);

    await context.haRest("POST", "/api/services/automation/trigger", { entity_id: entityId });
    const allOn = await becomes(async () => {
      const states = await Promise.all(booleans.map((id) => stateOf(context, id)));
      return states.every((state) => state === "on");
    });
    assert(allOn, `after a run: ${await statesOf(context, booleans)}`);
    const stored = await context.app.ok("GET", `/api/blueprints/flows/${entityId}/values`);
    assert(
      JSON.stringify(stored.values.after) === JSON.stringify(steps),
      `HA keeps the steps as ${JSON.stringify(stored.values.after)}`,
    );

    // A4 without the steps: HA takes the default (no steps), the third boolean stays off
    await context.haRest("POST", "/api/services/input_boolean/turn_off", { entity_id: booleans });
    await context.app.ok("PUT", `/api/blueprints/flows/${entityId}/values`, {
      values: { target, more: read.value },
    });
    await sleep(TIMING.settleMs);
    await context.haRest("POST", "/api/services/automation/trigger", { entity_id: entityId });
    const twoOn = await becomes(
      async () =>
        (await stateOf(context, target)) === "on" && (await stateOf(context, second)) === "on",
    );
    await sleep(TIMING.settleMs);
    assert(
      twoOn && (await stateOf(context, third)) === "off",
      `after the change: ${await statesOf(context, booleans)}`,
    );
  } finally {
    if (entityId) await context.app.request("DELETE", `/api/flows/${entityId}`);
    await sleep(TIMING.settleMs);
    await context.app.request("DELETE", `/api/blueprints?${ref}`);
    for (const boolean of booleans) {
      const booleanId = boolean.slice("input_boolean.".length);
      await context.socket
        .call("input_boolean/delete", { input_boolean_id: booleanId })
        .catch(() => {});
    }
  }
  return `${path}: YAML value read (tag refused), text as steps refused, HA ran target, YAML target and own step; without the steps the step stayed off`;
}

const statesOf = async (context, ids) =>
  (await Promise.all(ids.map(async (id) => `${id}=${await stateOf(context, id)}`))).join(", ");

/**
 * Before: the YAML the writer made up to 0.17 package 2 kept a NEL raw in a block, and HA read a key
 * after it that HomeAce never wrote (here a harmless `author`). After: the app refuses the raw
 * character and writes the escaped one as an escape, so HA reads the description as one text.
 */
async function checkLineBreaks(context) {
  const { before, after } = TEST_DATA.lineBreakBlueprint;
  const metadataOf = async (path) => (await listed(context))[path]?.metadata ?? {};
  try {
    const oldYaml = VERSION_1.replace(
      DESCRIPTION,
      `  description: |-\n    first\n    second${NEL}  author: Injected\n`,
    );
    await save(context, { path: before, yaml: oldYaml });
    const beforeAuthor = (await metadataOf(before)).author;
    assert(
      beforeAuthor === "Injected",
      `HA read no key after NEL (author ${JSON.stringify(beforeAuthor)}): the old risk is not shown`,
    );

    const raw = await context.app.ok("POST", "/api/blueprints/check", {
      text: VERSION_1.replace(DESCRIPTION, `  description: "second${NEL}  author: Injected"\n`),
    });
    assert(
      raw.isOk === false && raw.problems[0]?.code === "unreadable",
      `a raw NEL was taken: ${JSON.stringify(raw).slice(0, 200)}`,
    );

    await context.app.ok("POST", "/api/blueprints/import", {
      text: VERSION_1.replace(
        DESCRIPTION,
        '  description: "first\\nsecond\\N  author: Injected"\n',
      ),
      path: after,
    });
    const metadata = await metadataOf(after);
    // The description may lose the invisible NEL on the way (texts are cleaned); no key is added
    assert(
      metadata.author === undefined && String(metadata.description).startsWith("first"),
      `HA read ${JSON.stringify(metadata).slice(0, 200)}`,
    );
  } finally {
    for (const path of [before, after]) {
      await context.socket
        .call("blueprint/delete", { domain: DOMAIN, path })
        .catch(() => {});
    }
  }
  return `before: HA read author "Injected" after a raw NEL; after: raw refused, escaped text imported as one description`;
}

/** HA starts the automation itself (its trigger never fires) and the boolean goes on. */
async function runsAndSwitches(context, { entityId, target }) {
  const hasState = await becomes(
    async () => (await stateOf(context, entityId)) === "on",
  );
  assert(hasState, `${entityId} is not on`);
  await context.haRest("POST", "/api/services/automation/trigger", {
    entity_id: entityId,
  });
  const hasRun = await becomes(
    async () => (await stateOf(context, target)) === "on",
  );
  assert(hasRun, `${target} stayed ${await stateOf(context, target)}`);
}

async function checkFrozenCopy(context) {
  if (!context.shared.ownBlueprint?.isSaved)
    await save(context, { path: main, yaml: VERSION_1 });
  const target = await createBoolean(context);

  try {
    // An automation on version 1, made the way HA's own blueprint dialog makes it
    await createFromBlueprint(context, {
      ...onCopy,
      path: main,
      input: { target },
    });

    // Version 2 arrives: freeze version 1 first, move the automation over, then overwrite the main file
    await save(context, { path: copy, yaml: COPY_OF_VERSION_1 });
    await moveToBlueprint(context, {
      ...onCopy,
      path: copy,
      input: { target },
    });
    await save(context, { path: main, yaml: VERSION_2, allowOverride: true });
    const users = await usersOf(context, copy);
    assert(
      users.length === 1,
      `HA names ${users.length} automations on the copy`,
    );

    const blueprints = await listed(context);
    const copyName = blueprints[copy]?.metadata?.name;
    assert(
      copyName === "HA check light (Version 1)",
      `copy listed as ${JSON.stringify(copyName)}`,
    );
    assert(
      blueprints[main]?.metadata?.input?.door,
      "the main file is not version 2",
    );

    // Without the new required input HA refuses an automation on version 2
    const isMissingRefused = await isRefused(() =>
      createFromBlueprint(context, {
        ...onMain,
        path: main,
        input: { target },
      }),
    );
    assert(isMissingRefused, "HA took version 2 without its required input");

    // The automation on the copy runs, started by HA itself
    const entityId = await automationEntity(context, onCopy.id);
    const state = (await context.haRest("GET", `/api/states/${entityId}`))
      .state;
    assert(state === "on", `${entityId} is ${state}`);
    await context.haRest("POST", "/api/services/automation/trigger", {
      entity_id: entityId,
    });
    const hasRun = await becomes(
      async () => (await stateOf(context, target)) === "on",
    );
    assert(hasRun, `${target} stayed ${await stateOf(context, target)}`);

    // A copy still in use cannot be deleted; tidying up is only ever offered
    const isDeleteRefused = await isRefused(() =>
      context.socket.call("blueprint/delete", { domain: DOMAIN, path: copy }),
    );
    assert(isDeleteRefused, "HA deleted the copy while an automation used it");
    return `${entityId} on ${copy} ran; ${main} is version 2 and refuses a missing input`;
  } finally {
    await tidyUp(context, target);
  }
}

async function checkOwnThroughApp(context) {
  const { main, copy } = TEST_DATA.appOwnBlueprint;
  const ref = `domain=${DOMAIN}&path=${encodeURIComponent(main)}`;
  const recipeOf = async (text) =>
    (await context.app.ok("POST", "/api/blueprints/check", { text })).recipe;
  const own = (text) =>
    text.replace("  name: HA check light\n", "  name: HA check own\n");
  const version1 = await recipeOf(own(VERSION_1));
  const version2 = await recipeOf(own(VERSION_2));

  const saved = await context.app.ok("POST", "/api/blueprints/own", {
    recipe: version1,
  });
  assert(saved.path === main, `saved at ${saved.path}`);
  const target = await createBoolean(context);
  const other = await createBoolean(context);
  let entityId = null;
  try {
    entityId = (
      await context.app.ok("POST", "/api/blueprints/flows", {
        domain: DOMAIN,
        path: main,
        name: "Check own",
        values: { target },
      })
    ).entityId;

    // Version 2 needs a door: this automation stays on version 1, through its frozen copy
    const plan = await context.app.ok("POST", "/api/blueprints/own/plan", {
      domain: DOMAIN,
      path: main,
      recipe: version2,
    });
    assert(
      plan.rows?.[0]?.missing.join() === "door" && plan.next === 2 && plan.outside === null,
      `plan ${JSON.stringify(plan)}`,
    );
    const view = await context.app.ok("PUT", "/api/blueprints/own", {
      domain: DOMAIN,
      path: main,
      recipe: version2,
      note: "door added",
      stayOn: [entityId],
      allowDrop: plan.dropping,
      language: "en",
    });
    const rows = view.versions.map(
      (row) => `${row.number}:${row.path}:${row.users.join()}`,
    );
    assert(
      rows.join() === `1:${copy}:${entityId},2:${main}:`,
      `versions ${rows.join(" ")}`,
    );
    const copyName = (await listed(context))[copy]?.metadata?.name;
    assert(
      copyName === "HA check own (Version 1)",
      `copy listed as ${JSON.stringify(copyName)}`,
    );
    await sleep(TIMING.settleMs);
    await runsAndSwitches(context, { entityId, target });

    // Forward to version 2 only with the door; the copy is then unused and can go
    const move = `/api/blueprints/flows/${entityId}/move`;
    const refused = await context.app.request("POST", move, {
      number: 2,
      values: { target: other },
    });
    assert(
      refused.status === 422,
      `a move without the door gave ${refused.status}`,
    );
    const moved = await context.app.ok("POST", move, {
      number: 2,
      values: { target: other, door: target },
    });
    assert(moved.unusedCopy === copy, `moved ${JSON.stringify(moved)}`);
    await sleep(TIMING.settleMs);
    await runsAndSwitches(context, { entityId, target: other });

    const copyRef = `domain=${DOMAIN}&path=${encodeURIComponent(copy)}`;
    await context.app.ok("DELETE", `/api/blueprints?${copyRef}`);
    const after = await context.app.ok(
      "GET",
      `/api/blueprints/own/versions?${ref}`,
    );
    assert(
      after.versions[0]?.path === null,
      `version 1 still has ${after.versions[0]?.path}`,
    );
    return `${entityId}: ran on ${copy}, moved to version 2 and ran, copy removed, version 1 kept`;
  } finally {
    if (entityId) await context.app.request("DELETE", `/api/flows/${entityId}`);
    await sleep(TIMING.settleMs);
    for (const path of [copy, main]) {
      await context.socket
        .call("blueprint/delete", { domain: DOMAIN, path })
        .catch(() => {});
    }
    for (const boolean of [target, other]) {
      const booleanId = boolean.slice("input_boolean.".length);
      await context.socket
        .call("input_boolean/delete", { input_boolean_id: booleanId })
        .catch(() => {});
    }
  }
}

/** A boolean only this check switches, so nothing else in the test home reacts. */
async function createBoolean(context) {
  const { id } = await context.socket.call("input_boolean/create", {
    name: "Check blueprint",
  });
  await sleep(TIMING.settleMs);
  return `input_boolean.${id}`;
}

async function createFromBlueprint(
  context,
  { id, name, path, input, description = "" },
) {
  await context.haRest("POST", `/api/config/automation/config/${id}`, {
    alias: name,
    description,
    use_blueprint: { path, input },
  });
  await sleep(TIMING.settleMs);
}

/**
 * Puts an automation on another blueprint the way the app must: HA compares the filled-in automation,
 * and the frozen copy fills in the same, so HA would keep the old entity and its old blueprint (until
 * a restart: the copy counts as unused and can be deleted in HA). One save with a changed description
 * and one back make HA build the automation anew.
 */
async function moveToBlueprint(context, automation) {
  await createFromBlueprint(context, automation);
  await createFromBlueprint(context, { ...automation, description: " " });
  await createFromBlueprint(context, automation);
}

const usersOf = async (context, path) =>
  (
    await context.socket.call("search/related", {
      item_type: "automation_blueprint",
      item_id: path,
    })
  ).automation ?? [];

const stateOf = async (context, entityId) =>
  (await context.haRest("GET", `/api/states/${entityId}`)).state;

/** The entity of the automation with this config ID, once HA has loaded it. */
async function automationEntity(context, id) {
  let entityId;
  await becomes(async () => {
    const states = await context.haRest("GET", "/api/states");
    entityId = states.find(
      (state) =>
        state.entity_id.startsWith("automation.") && state.attributes.id === id,
    )?.entity_id;
    return Boolean(entityId);
  });
  assert(entityId, `HA did not load automation ${id}`);
  return entityId;
}

async function becomes(read) {
  const deadline = Date.now() + TIMING.runMs * 5;

  while (Date.now() < deadline) {
    if (await read()) return true;
    await sleep(TIMING.pollMs);
  }
  return false;
}

/** Leaves the test home as it was, also after a failed step. */
async function tidyUp(context, target) {
  for (const { id } of [onCopy, onMain]) {
    await context
      .haRest("DELETE", `/api/config/automation/config/${id}`)
      .catch(() => {});
  }
  await sleep(TIMING.settleMs);
  for (const path of [copy, main]) {
    await context.socket
      .call("blueprint/delete", { domain: DOMAIN, path })
      .catch(() => {});
  }
  const id = target.slice("input_boolean.".length);
  await context.socket
    .call("input_boolean/delete", { input_boolean_id: id })
    .catch(() => {});
}

/**
 * A script moves onto a second blueprint file that fills in the same, the way the app must move it
 * (`EditorService.moveToBlueprint`): config, a changed description, config again. What HA names after
 * the first save alone goes into the result, so a change in HA shows up.
 */
async function checkScriptMove(context) {
  const { first, second, script } = TEST_DATA.scriptBlueprint;
  const entityId = `script.${script.key}`;
  const configPath = `/api/config/script/config/${script.key}`;
  const scriptUsers = async (path) =>
    (
      await context.socket.call("search/related", {
        item_type: "script_blueprint",
        item_id: path,
      })
    ).script ?? [];
  const saveScript = async (path, target, description = "") => {
    await context.haRest("POST", configPath, {
      alias: script.name,
      description,
      use_blueprint: { path, input: { target } },
    });
    await sleep(TIMING.settleMs);
  };

  await context.socket.call("blueprint/save", {
    domain: "script",
    path: first,
    yaml: SCRIPT_BLUEPRINT,
  });
  await context.socket.call("blueprint/save", {
    domain: "script",
    path: second,
    yaml: SCRIPT_BLUEPRINT.replace(
      "  name: HA check script\n",
      "  name: HA check script (Version 1)\n",
    ),
  });
  const target = await createBoolean(context);
  try {
    await saveScript(first, target);
    const onFirst = await becomes(async () =>
      (await scriptUsers(first)).includes(entityId),
    );
    assert(onFirst, `HA does not name ${entityId} on ${first}`);

    await saveScript(second, target);
    const afterOne = (await scriptUsers(second)).includes(entityId);
    await saveScript(second, target, " ");
    await saveScript(second, target);

    const onSecond = await becomes(async () =>
      (await scriptUsers(second)).includes(entityId),
    );
    assert(onSecond, `HA does not name ${entityId} on ${second} after three saves`);
    assert(
      !(await scriptUsers(first)).includes(entityId),
      `HA still names ${entityId} on ${first}`,
    );

    await context.haRest("POST", "/api/services/script/turn_on", {
      entity_id: entityId,
    });
    const hasRun = await becomes(
      async () => (await stateOf(context, target)) === "on",
    );
    assert(hasRun, `${target} stayed ${await stateOf(context, target)}`);
    return `${entityId} on ${second} after three saves and ran; after one save HA named it there: ${afterOne}`;
  } finally {
    await context.haRest("DELETE", configPath).catch(() => {});
    await sleep(TIMING.settleMs);
    for (const path of [second, first]) {
      await context.socket
        .call("blueprint/delete", { domain: "script", path })
        .catch(() => {});
    }
    await context.socket
      .call("input_boolean/delete", {
        input_boolean_id: target.slice("input_boolean.".length),
      })
      .catch(() => {});
  }
}

/**
 * "Blueprint daraus machen" and "Automation auf die Blueprint umstellen" through the app: a plain
 * automation, an own blueprint that fills in the same, then the switch. Other values make another
 * flow: refused unless confirmed on purpose.
 */
async function checkAdoptThroughApp(context) {
  const { main, automation } = TEST_DATA.adoptBlueprint;
  const target = await createBoolean(context);
  const other = await createBoolean(context);
  const configPath = `/api/config/automation/config/${automation.id}`;
  try {
    await context.haRest("POST", configPath, {
      alias: automation.name,
      description: "Made by hand",
      triggers: [{ trigger: "event", event_type: "homeace_ha_check_never" }],
      actions: [
        { action: "input_boolean.turn_on", target: { entity_id: target } },
      ],
    });
    await sleep(TIMING.settleMs);
    const entityId = await automationEntity(context, automation.id);

    const text = VERSION_1.replace(
      "  name: HA check light\n",
      "  name: HA check adopt\n",
    );
    const { recipe } = await context.app.ok("POST", "/api/blueprints/check", {
      text,
    });
    // Made from this automation: only it may be switched onto the blueprint
    const saved = await context.app.ok("POST", "/api/blueprints/own", {
      recipe,
      fromEntityId: entityId,
    });
    assert(saved.path === main, `saved at ${saved.path}`);

    const adopt = `/api/blueprints/flows/${entityId}/adopt`;
    const refused = await context.app.request("POST", adopt, {
      domain: DOMAIN,
      path: main,
      values: { target: other },
    });
    assert(
      refused.status === 409,
      `another flow without confirming gave ${refused.status}`,
    );
    const adopted = await context.app.ok("POST", adopt, {
      domain: DOMAIN,
      path: main,
      values: { target },
    });
    assert(adopted.isSame === true, `adopted ${JSON.stringify(adopted)}`);

    const stored = await context.haRest("GET", configPath);
    assert(
      stored.use_blueprint?.path === main &&
        stored.alias === automation.name &&
        stored.description === "Made by hand" &&
        stored.actions === undefined,
      `stored ${JSON.stringify(stored)}`,
    );
    const onMain = await becomes(async () =>
      (await usersOf(context, main)).includes(entityId),
    );
    assert(onMain, `HA does not name ${entityId} on ${main}`);
    await runsAndSwitches(context, { entityId, target });
    return `${entityId} switched onto ${main} with name and description, ran; another flow refused (409)`;
  } finally {
    await context.haRest("DELETE", configPath).catch(() => {});
    await sleep(TIMING.settleMs);
    const ref = `domain=${DOMAIN}&path=${encodeURIComponent(main)}`;
    await context.app.request("DELETE", `/api/blueprints?${ref}`).catch(() => {});
    await context.socket
      .call("blueprint/delete", { domain: DOMAIN, path: main })
      .catch(() => {});
    for (const boolean of [target, other]) {
      await context.socket
        .call("input_boolean/delete", {
          input_boolean_id: boolean.slice("input_boolean.".length),
        })
        .catch(() => {});
    }
  }
}

/**
 * "Läuft gerade" (0.17 package 6, point 11): the app reads a run in progress from HA's state, an
 * automation's `current` attribute and a script's state `on`. Both wait here; after stopping,
 * neither counts. HA's REST `automation/trigger` answers only after the run ended, so the check
 * does not wait for it.
 */
async function checkRunning(context) {
  const { script, automation } = TEST_DATA.running;
  const scriptId = `script.${script.key}`;
  const scriptPath = `/api/config/script/config/${script.key}`;
  const automationPath = `/api/config/automation/config/${automation.id}`;
  const wait = { delay: { seconds: 60 } };
  const running = (entityIds) =>
    context.app.ok("POST", "/api/blueprints/flows/running", { entityIds });

  await context.haRest("POST", scriptPath, { alias: script.name, sequence: [wait] });
  await context.haRest("POST", automationPath, {
    alias: automation.name,
    triggers: [],
    actions: [wait],
  });
  await sleep(TIMING.settleMs);
  const automationId = await automationEntity(context, automation.id);
  // HA ignores turn_on for a script it has not loaded yet
  const scriptLoaded = await becomes(async () => {
    const states = await context.haRest("GET", "/api/states");
    return states.some((state) => state.entity_id === scriptId);
  });
  assert(scriptLoaded, `HA did not load ${scriptId}`);
  const ids = [scriptId, automationId, "automation.ha_check_not_there"];
  try {
    assert((await running(ids)).length === 0, "something counts as running before it started");

    await context.haRest("POST", "/api/services/script/turn_on", { entity_id: scriptId });
    // Answers when the run ended (stopped below), so not awaited here
    const triggered = context
      .haRest("POST", "/api/services/automation/trigger", { entity_id: automationId })
      .catch((error) => error);
    let now = [];
    const both = await becomes(async () => {
      now = await running(ids);
      return now.includes(scriptId) && now.includes(automationId);
    });
    assert(both, `running: ${JSON.stringify(now)}`);
    assert(!now.includes("automation.ha_check_not_there"), "an unknown flow counts as running");

    await context.haRest("POST", "/api/services/script/turn_off", { entity_id: scriptId });
    await context.haRest("POST", "/api/services/automation/turn_off", {
      entity_id: automationId,
    });
    await triggered;
    const stopped = await becomes(async () => (await running(ids)).length === 0);
    assert(stopped, `still running after stopping: ${JSON.stringify(await running(ids))}`);
    return `${scriptId} and ${automationId} counted while waiting, not before or after`;
  } finally {
    await context.haRest("DELETE", scriptPath).catch(() => {});
    await context.haRest("DELETE", automationPath).catch(() => {});
    await sleep(TIMING.settleMs);
  }
}
