// Checks for plain entities (0.16): their properties in HA's entity registry, the area of their
// device, unit and decimal places, "Show as", switching them off and on, and changing several at once.
// Every check puts back what it changed, so later checks see the test home as before.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

/** What the app answers when HA refuses an area of its own (HA 2026.11 and newer). */
const AREA_NEEDS_NAME = "ENTRY_AREA_NEEDS_NAME_REST_SAVED";
const ENABLE_BLOCKED_DEVICE = "ENTITY_ENABLE_BLOCKED_DEVICE";
const DEVICE_CLASS_NOT_OFFERED = "ENTITY_DEVICE_CLASS_NOT_OFFERED";
const UNIT_NOT_OFFERED = "ENTITY_UNIT_NOT_OFFERED";
/** A code that must never leave HA through the app. */
const SECRET_CODE = "4711";
const CHECK_ICON = "mdi:test-tube";
/** The app's own words for a name with a control character or half a character pair (0.18). */
const NAME_CHARACTERS = "ENTRY_NAME_CHARACTERS";
/** Half a character pair (a lone surrogate): HA's JSON reader refuses it and drops the connection. */
const HALF_CHARACTER = "\ud800";

export const ENTITY_CHECKS = [
  {
    area: "Entities",
    name: "properties and the list never carry the options (code of a lock)",
    run: checkNoOptions,
  },
  {
    area: "Entities",
    name: "area without a name of its own: rest saved; with one: area saved",
    run: checkEntityArea,
  },
  {
    area: "Entities",
    name: "area of the device, asked for on purpose",
    run: checkDeviceArea,
  },
  {
    area: "Entities",
    name: "switch off, listed as disabled, switch on; refused while the device is off",
    run: checkEnable,
  },
  {
    area: "Entities",
    name: "unit and decimal places from HA's list",
    run: checkDisplay,
  },
  {
    area: "Entities",
    name: "show as: within the group, refused outside",
    run: checkDeviceClass,
  },
  {
    area: "Entities",
    name: "several at once: labels and favorite, one result each",
    run: checkBulk,
  },
  {
    area: "Entities",
    name: "half a character pair in a name: refused before HA, the connection stays",
    run: checkHalfCharacter,
  },
];

const registryEntry = (context, entityId) =>
  context.socket.call("config/entity_registry/get", { entity_id: entityId });
const propertiesOf = (context, entityId) =>
  context.app.ok("GET", `/api/entities/${entityId}/properties`);

/** Entity IDs of one domain that HA has a state for. */
async function entityIdsOf(context, domain) {
  const states = await context.haRest("GET", "/api/states");
  return states
    .map((state) => state.entity_id)
    .filter((id) => id.startsWith(`${domain}.`));
}

/**
 * A lock or alarm panel in the registry; the demo's locks have none, then any entity in the registry
 * gets the lock's options (HA stores options of any domain on any entry).
 */
async function entityForCode(context) {
  const registry = await context.socket.call("config/entity_registry/list");
  const states = await context.haRest("GET", "/api/states");
  const withState = new Set(states.map((state) => state.entity_id));
  const inRegistry = registry.filter(
    (entry) => withState.has(entry.entity_id) && !entry.disabled_by,
  );
  const lock = inRegistry.find((entry) =>
    /^(lock|alarm_control_panel)\./.test(entry.entity_id),
  );

  return (
    lock ?? inRegistry.find((entry) => entry.entity_id.startsWith("sensor."))
  )?.entity_id;
}

async function checkNoOptions(context) {
  const lock = await entityForCode(context);
  assert(lock, "no entity in the registry");
  await context.socket.call("config/entity_registry/update", {
    entity_id: lock,
    options_domain: "lock",
    options: { default_code: SECRET_CODE },
  });

  try {
    const stored = await registryEntry(context, lock);
    assert(
      stored.options?.lock?.default_code === SECRET_CODE,
      "HA did not keep the code",
    );
    const properties = JSON.stringify(await propertiesOf(context, lock));
    const list = JSON.stringify(
      await context.app.ok("GET", "/api/entities?withDisabled=true"),
    );

    // The code as a value of its own: random IDs (devices, contexts) may contain the same digits
    const carriesCode = (json) =>
      json.includes(`"${SECRET_CODE}"`) || json.includes("default_code");
    assert(
      !carriesCode(properties) && !properties.includes('"options"'),
      properties,
    );
    assert(!carriesCode(list), "the list carries the code");
    return `${lock}: ${properties.length} characters of properties, no options`;
  } finally {
    await context.socket.call("config/entity_registry/update", {
      entity_id: lock,
      options_domain: "lock",
      options: {},
    });
  }
}

/** The last demo light: the setup put the first two into areas. */
async function lightWithoutName(context) {
  const lights = await entityIdsOf(context, "light");
  for (const entityId of lights.toReversed()) {
    const properties = await propertiesOf(context, entityId);
    if (!properties.hasOwnName && properties.deviceId) return properties;
  }
  throw new Error(
    `no demo light without a name of its own among ${lights.join(", ")}`,
  );
}

/**
 * A name with half a character pair never reaches HA (the app checks every text before sending and
 * says so in its own words, `ENTRY_NAME_CHARACTERS`); the next save over the same connection works.
 */
async function checkHalfCharacter(context) {
  const { entityId } = await lightWithoutName(context);
  try {
    const refused = await context.app.request("PATCH", `/api/entities/${entityId}`, {
      name: `Check lamp ${HALF_CHARACTER}`,
    });
    assert(
      refused.status === 400 && refused.message === NAME_CHARACTERS,
      `half a character: ${refused.status} ${refused.message}`,
    );
    const untouched = await registryEntry(context, entityId);
    assert(untouched.name === null, `name saved anyway: ${untouched.name}`);

    await context.app.ok("PATCH", `/api/entities/${entityId}`, { name: "Check lamp" });
    const saved = await registryEntry(context, entityId);
    assert(saved.name === "Check lamp", `next save: ${saved.name}`);
    return `${entityId}: refused (${refused.message}), the next save went through`;
  } finally {
    await context.app.ok("PATCH", `/api/entities/${entityId}`, { name: null });
  }
}

async function checkEntityArea(context) {
  const light = await lightWithoutName(context);
  const { entityId } = light;
  const area = await context.app.ok("POST", "/api/areas", {
    name: "Check entity area",
    icon: "mdi:sofa",
  });

  try {
    // Without a name of its own: HA 2026.11 and newer refuse the area, the icon must still be saved
    const first = await context.app.request(
      "PATCH",
      `/api/entities/${entityId}`,
      {
        areaId: area.areaId,
        icon: CHECK_ICON,
      },
    );
    const afterFirst = await registryEntry(context, entityId);
    assert(
      afterFirst.icon === CHECK_ICON,
      `icon not saved: ${first.status} ${first.message}`,
    );
    const isRefused = first.status === 400 && first.message === AREA_NEEDS_NAME;
    const isTaken = first.status === 200 && afterFirst.area_id === area.areaId;
    assert(isRefused || isTaken, `area: ${first.status} ${first.message}`);
    if (isRefused)
      assert(afterFirst.area_id === null, `area kept: ${afterFirst.area_id}`);

    // With a name of its own the area is taken everywhere
    const second = await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      name: "Check lamp",
      areaId: area.areaId,
    });
    const afterSecond = await registryEntry(context, entityId);
    assert(
      afterSecond.area_id === area.areaId,
      `area with name: ${afterSecond.area_id}`,
    );
    assert(
      second.properties.hasOwnName && second.properties.areaId === area.areaId,
      "properties",
    );

    const how = isRefused
      ? "refused without a name, icon saved"
      : "taken without a name";
    return `${entityId}: ${how}; with a name taken`;
  } finally {
    await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      areaId: null,
    });
    await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      name: null,
      icon: null,
    });
    await context.app.ok("DELETE", `/api/areas/${area.areaId}`);
  }
}

async function checkDeviceArea(context) {
  const light = await lightWithoutName(context);
  const area = await context.app.ok("POST", "/api/areas", {
    name: "Check device area",
    icon: "mdi:sofa",
  });

  try {
    // Missing area: refused, nothing written
    const missing = await context.app.request(
      "POST",
      `/api/entities/${light.entityId}/device-area`,
      {},
    );
    assert(
      missing.status === 400,
      `without an area: ${missing.status} ${missing.message}`,
    );

    const result = await context.app.ok(
      "POST",
      `/api/entities/${light.entityId}/device-area`,
      {
        areaId: area.areaId,
      },
    );
    const devices = await context.socket.call("config/device_registry/list");
    const device = devices.find((item) => item.id === light.deviceId);
    const properties = await propertiesOf(context, light.entityId);

    assert(device?.area_id === area.areaId, `device area: ${device?.area_id}`);
    assert(
      result.followingEntityIds.includes(light.entityId),
      JSON.stringify(result),
    );
    assert(
      properties.deviceAreaId === area.areaId && properties.areaId === null,
      "properties",
    );
    return `${result.deviceName}: ${result.followingEntityIds.length} entities follow`;
  } finally {
    await context.app.ok(
      "POST",
      `/api/entities/${light.entityId}/device-area`,
      {
        areaId: light.deviceAreaId,
      },
    );
    await context.app.ok("DELETE", `/api/areas/${area.areaId}`);
  }
}

/** A sensor of the demo with a device, so its device can be switched off too. */
async function sensorWithDevice(context) {
  const sensors = await entityIdsOf(context, "sensor");
  for (const entityId of sensors) {
    const properties = await propertiesOf(context, entityId);
    if (properties.deviceId && properties.isInRegistry) return properties;
  }
  throw new Error("no demo sensor with a device");
}

async function checkEnable(context) {
  const sensor = await sensorWithDevice(context);
  const { entityId, deviceId } = sensor;
  const listed = async () => {
    const list = await context.app.ok("GET", "/api/entities?withDisabled=true");
    const plain = await context.app.ok("GET", "/api/entities");
    return {
      withDisabled: list.find((item) => item.entityId === entityId),
      isInPlain: plain.some((item) => item.entityId === entityId),
    };
  };

  try {
    // Off by the user: in the list only when asked for
    const off = await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      isDisabled: true,
    });
    assert(
      (await registryEntry(context, entityId)).disabled_by === "user",
      "not disabled",
    );
    await sleep(TIMING.runMs);
    const whileOff = await listed();
    assert(
      whileOff.withDisabled?.isDisabled === true,
      JSON.stringify(whileOff.withDisabled),
    );
    assert(!whileOff.isInPlain, "a disabled entity is in the plain list");

    // On again
    const on = await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      isDisabled: false,
    });
    assert(
      (await registryEntry(context, entityId)).disabled_by === null,
      "not enabled",
    );

    // Its device off: HA switches the entity off as well, switching it on alone is refused
    await context.socket.call("config/device_registry/update", {
      device_id: deviceId,
      disabled_by: "user",
    });
    await sleep(TIMING.settleMs);
    const blocked = await context.app.request(
      "PATCH",
      `/api/entities/${entityId}`,
      {
        isDisabled: false,
      },
    );
    assert(
      blocked.status === 400 && blocked.message === ENABLE_BLOCKED_DEVICE,
      `with the device off: ${blocked.status} ${blocked.message}`,
    );

    return `${entityId}: reload delay ${off.reloadDelay ?? "-"} / ${on.reloadDelay ?? "-"} s; blocked while the device is off`;
  } finally {
    await context.socket.call("config/device_registry/update", {
      device_id: deviceId,
      disabled_by: null,
    });
    await sleep(TIMING.settleMs);
    const entry = await registryEntry(context, entityId);
    if (entry.disabled_by) {
      await context.socket.call("config/entity_registry/update", {
        entity_id: entityId,
        disabled_by: null,
      });
    }
  }
}

async function checkDisplay(context) {
  const sensors = await entityIdsOf(context, "sensor");
  let sensor;
  for (const entityId of sensors) {
    const properties = await propertiesOf(context, entityId);
    if (
      properties.display.unitChoices.length > 1 &&
      properties.display.canSetPrecision
    ) {
      sensor = properties;
      break;
    }
  }
  assert(sensor, "no demo sensor with a unit that can be changed");
  const { entityId, display } = sensor;
  const otherUnit = display.unitChoices.find((unit) => unit !== display.unit);

  try {
    const refused = await context.app.request(
      "PATCH",
      `/api/entities/${entityId}/display`,
      {
        unit: "not-a-unit",
      },
    );
    assert(
      refused.status === 400 && refused.message === UNIT_NOT_OFFERED,
      `${refused.status} ${refused.message}`,
    );

    await context.app.ok("PATCH", `/api/entities/${entityId}/display`, {
      unit: otherUnit,
      precision: 1,
    });
    await sleep(TIMING.settleMs);
    const stored =
      (await registryEntry(context, entityId)).options?.sensor ?? {};
    const state = await context.haRest("GET", `/api/states/${entityId}`);

    assert(
      stored.unit_of_measurement === otherUnit &&
        stored.display_precision === 1,
      JSON.stringify(stored),
    );
    assert(
      state.attributes.unit_of_measurement === otherUnit,
      `state unit: ${state.attributes.unit_of_measurement}`,
    );
    return `${entityId}: ${display.unit} → ${otherUnit} (${display.unitChoices.length} units), 1 decimal place`;
  } finally {
    await context.app.ok("PATCH", `/api/entities/${entityId}/display`, {
      unit: null,
      precision: null,
    });
  }
}

async function checkDeviceClass(context) {
  const binarySensors = await entityIdsOf(context, "binary_sensor");
  let sensor;
  for (const entityId of binarySensors) {
    const properties = await propertiesOf(context, entityId);
    if (properties.display.deviceClassChoices.length > 1) {
      sensor = properties;
      break;
    }
  }
  assert(sensor, "no demo binary sensor with a choice of device classes");
  const { entityId, display } = sensor;
  const other = display.deviceClassChoices.find(
    (item) => item !== display.deviceClass,
  );

  try {
    const refused = await context.app.request(
      "PATCH",
      `/api/entities/${entityId}`,
      {
        deviceClass: display.deviceClassChoices.includes("smoke")
          ? "door"
          : "smoke",
      },
    );
    assert(
      refused.status === 400 && refused.message === DEVICE_CLASS_NOT_OFFERED,
      `${refused.status} ${refused.message}`,
    );

    const changed = await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      deviceClass: other,
    });
    const stored = await registryEntry(context, entityId);
    assert(stored.device_class === other, `stored: ${stored.device_class}`);
    assert(
      changed.properties.display.isDeviceClassChanged,
      "not marked as changed",
    );
    return `${entityId}: ${display.deviceClass} → ${other} (${display.deviceClassChoices.length} in the group)`;
  } finally {
    await context.app.ok("PATCH", `/api/entities/${entityId}`, {
      deviceClass: null,
    });
  }
}

async function checkBulk(context) {
  const lights = (await entityIdsOf(context, "light")).slice(-2);
  const label = await context.app.ok("POST", "/api/labels", {
    name: "Check bulk",
    color: null,
  });
  const entityIds = [...lights, "light.does_not_exist"];

  try {
    const results = await context.app.ok("POST", "/api/entities/bulk", {
      entityIds,
      changes: { addLabelIds: [label.labelId], isFavorite: true },
    });
    const byId = Object.fromEntries(
      results.map((result) => [result.entityId, result]),
    );
    assert(results.length === entityIds.length, JSON.stringify(results));
    assert(
      lights.every((id) => byId[id]?.isOk),
      JSON.stringify(results),
    );
    assert(
      byId["light.does_not_exist"]?.isOk === false,
      "an unknown entity counted as done",
    );

    for (const entityId of lights) {
      const entry = await registryEntry(context, entityId);
      assert(
        entry.labels.includes(label.labelId),
        `${entityId}: ${entry.labels.join(", ")}`,
      );
    }
    const { favorites } = await context.app.ok("GET", "/api/entities/extras");
    assert(
      lights.every((id) => favorites.includes(id)),
      `favorites: ${favorites.join(", ")}`,
    );
    assert(
      !favorites.includes("light.does_not_exist"),
      "an unknown entity became a favorite",
    );

    await context.app.ok("POST", "/api/entities/bulk", {
      entityIds: lights,
      changes: { removeLabelIds: [label.labelId], isFavorite: false },
    });
    const after = await Promise.all(
      lights.map((id) => registryEntry(context, id)),
    );
    assert(
      after.every((entry) => !entry.labels.includes(label.labelId)),
      "label not taken away",
    );
    return `${lights.length} done, 1 refused (${byId["light.does_not_exist"].message})`;
  } finally {
    await context.app.ok("DELETE", `/api/labels/${label.labelId}`);
  }
}
