// Checks for the schedule helper (0.17): the row "Schedule helper" of docs/ha-compatibility.md and the
// rules of docs/features/schedules.md. A block over midnight goes through the app into HA, comes back
// whole, its extras stand on the entity; a change, three refusals, a copy and the delete.
// With --mitternacht a last check moves HA's time zone so that its midnight comes within half an hour
// and waits for it (the entity must stay "on"); without, that one is not run.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];
const INTL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const COMFORT = { mode: "comfort", temperature: 21.5, eco: false };
const NAME = "HA check heating";
const COPY_NAME = `${NAME} copy`;
/** The midnight check: HA's midnight at least this far away (time to set everything up) … */
const MIDNIGHT_MIN_AHEAD_MS = 60_000;
/** … and at most this far (time zones differ by 30 minutes at most). */
const MIDNIGHT_MAX_AHEAD_MS = 32 * 60_000;
const AFTER_MIDNIGHT_MS = 45_000;
const POLL_MS = 5000;

export const SCHEDULE_CHECKS = [
  {
    area: "Schedule helper",
    name: "create with a block over midnight and extras: HA stores two parts, the app reads one week, the extras are attributes",
    run: checkCreate,
  },
  {
    area: "Schedule helper",
    name: "save unchanged and changed: HA keeps every block and the seconds; three refusals change nothing",
    run: checkChange,
  },
  {
    area: "Schedule helper",
    name: "copy and delete",
    run: checkCopyDelete,
  },
  ...(process.argv.includes("--mitternacht")
    ? [
        {
          area: "Schedule helper",
          name: "stays on through midnight (HA's time zone moved for it, then back)",
          run: checkMidnight,
        },
      ]
    : []),
];

/** Weekday index (0 = Monday) and seconds of the day at `date` in `timeZone`. */
function localNow(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type).value;
  return {
    day: INTL_DAYS.indexOf(part("weekday")),
    second:
      Number(part("hour")) * 3600 +
      Number(part("minute")) * 60 +
      Number(part("second")),
  };
}

const two = (number) => String(number).padStart(2, "0");
const timeOf = (second) =>
  `${two(Math.floor(second / 3600))}:${two(Math.floor((second % 3600) / 60))}:${two(second % 60)}`;

async function timeZoneOf(context) {
  return (await context.socket.call("get_config")).time_zone;
}

async function storedByName(context, name) {
  return (await context.socket.call("schedule/list")).find(
    (item) => item.name === name,
  );
}

/** The seven days of a stored schedule, as the app's settings carry them. */
function weekOf(stored) {
  return Object.fromEntries(WEEKDAYS.map((day) => [day, stored?.[day] ?? []]));
}

/**
 * Today from an hour ago (at least 00:00) until 24:00 and tomorrow 00:00–02:00, both with the same
 * extras: one block over midnight that runs now. The day after tomorrow a block with seconds.
 */
function weekAroundNow(timeZone) {
  const { day, second } = localNow(timeZone);
  const from = Math.max(0, Math.floor((second - 3600) / 60) * 60);
  const week = Object.fromEntries(WEEKDAYS.map((name) => [name, []]));
  week[WEEKDAYS[day]] = [{ from: timeOf(from), to: "24:00:00", data: COMFORT }];
  week[WEEKDAYS[(day + 1) % 7]] = [
    { from: "00:00:00", to: "02:00:00", data: COMFORT },
  ];
  week[WEEKDAYS[(day + 2) % 7]] = [{ from: "06:00:30", to: "07:15:45" }];
  return { week, today: WEEKDAYS[day], tomorrow: WEEKDAYS[(day + 1) % 7] };
}

async function checkCreate(context) {
  const timeZone = await timeZoneOf(context);
  const { week, today, tomorrow } = weekAroundNow(timeZone);
  const { entityId } = await context.app.ok("POST", "/api/helpers", {
    type: "schedule",
    name: NAME,
    settings: { week },
  });
  context.shared.schedule = { entityId, week };
  await sleep(TIMING.settleMs);

  const stored = await storedByName(context, NAME);
  assert(stored, "HA has no such schedule");
  assert(
    stored[today].at(-1)?.to === "24:00:00" &&
      stored[tomorrow][0]?.from === "00:00:00",
    `stored as ${JSON.stringify({ [today]: stored[today], [tomorrow]: stored[tomorrow] })}`,
  );
  assert(
    JSON.stringify(weekOf(stored)) === JSON.stringify(week),
    `HA has ${JSON.stringify(weekOf(stored))}`,
  );

  const view = await context.app.ok("GET", `/api/helpers/${entityId}/settings`);
  assert(view.type === "schedule", `type ${view.type}`);
  assert(
    JSON.stringify(view.settings.week) === JSON.stringify(week),
    `the app reads ${JSON.stringify(view.settings.week)}`,
  );
  assert(
    view.timeZone === timeZone,
    `time zone ${view.timeZone}, HA has ${timeZone}`,
  );

  const state = await context.haRest("GET", `/api/states/${entityId}`);
  assert(
    state.state === "on",
    `state ${state.state} at ${JSON.stringify(localNow(timeZone))}`,
  );
  for (const [key, value] of Object.entries(COMFORT)) {
    assert(
      state.attributes[key] === value,
      `attribute ${key}: ${state.attributes[key]}`,
    );
  }
  // HA names midnight as the next change, though the block runs on; the app works it out itself
  const next = localNow(timeZone, new Date(state.attributes.next_event));
  assert(next.second === 0, `next_event ${state.attributes.next_event}`);
  return `${entityId}, ${timeZone}, next_event ${state.attributes.next_event}`;
}

async function checkChange(context) {
  const { entityId, week } = context.shared.schedule;
  const path = `/api/helpers/${entityId}/settings`;

  // Unchanged: HA has exactly the same afterwards, seconds included
  await context.app.ok("PUT", path, { settings: { week } });
  assert(
    JSON.stringify(weekOf(await storedByName(context, NAME))) ===
      JSON.stringify(week),
    "an unchanged save changed HA's week",
  );

  // Changed: the extra on both parts, the name stays
  const warmer = structuredClone(week);
  for (const day of WEEKDAYS) {
    for (const block of warmer[day])
      if (block.data) block.data.temperature = 22;
  }
  await context.app.ok("PUT", path, { settings: { week: warmer } });
  await sleep(TIMING.settleMs);
  const stored = await storedByName(context, NAME);
  assert(stored, "the name was lost");
  assert(
    JSON.stringify(weekOf(stored)) === JSON.stringify(warmer),
    JSON.stringify(stored),
  );
  const state = await context.haRest("GET", `/api/states/${entityId}`);
  assert(
    state.attributes.temperature === 22,
    `attribute ${state.attributes.temperature}`,
  );

  // Refused by the app before HA: overlap, a key HA would take, 24:00 as a start
  const day = WEEKDAYS.find((name) => warmer[name].length === 0);
  const refusals = [
    [
      "SCHEDULE_OVERLAP",
      [
        { from: "08:00:00", to: "10:00:00" },
        { from: "09:00:00", to: "11:00:00" },
      ],
    ],
    [
      "SCHEDULE_EXTRA_INVALID",
      [{ from: "08:00:00", to: "09:00:00", data: { "Mode X": "a" } }],
    ],
    ["SCHEDULE_TIME", [{ from: "24:00:00", to: "24:00:00" }]],
  ];
  for (const [message, blocks] of refusals) {
    const answer = await context.app.request("PUT", path, {
      settings: { week: { ...warmer, [day]: blocks } },
    });
    assert(
      answer.status === 400 && answer.message === message,
      `${message}: ${answer.status} ${answer.message}`,
    );
  }
  assert(
    JSON.stringify(weekOf(await storedByName(context, NAME))) ===
      JSON.stringify(warmer),
    "a refused save changed HA's week",
  );
  context.shared.schedule.week = warmer;
  return "unchanged, changed, 3 refused";
}

async function checkCopyDelete(context) {
  const { entityId, week } = context.shared.schedule;
  const copy = await context.app.ok(
    "POST",
    `/api/entries/${entityId}/duplicate`,
    {
      name: COPY_NAME,
    },
  );
  const copied = await storedByName(context, COPY_NAME);
  assert(
    JSON.stringify(weekOf(copied)) === JSON.stringify(week),
    `copy: ${JSON.stringify(copied)}`,
  );

  await context.app.ok("DELETE", `/api/helpers/${copy.entityId}`);
  await context.app.ok("DELETE", `/api/helpers/${entityId}`);
  const left = (await context.socket.call("schedule/list")).filter((item) =>
    [NAME, COPY_NAME].includes(item.name),
  );
  assert(
    left.length === 0,
    `left in HA: ${left.map((item) => item.name).join(", ")}`,
  );
  return `copy ${copy.entityId}, both deleted`;
}

function msToMidnight(timeZone, now = new Date()) {
  return (
    (24 * 3600 - localNow(timeZone, now).second) * 1000 - now.getMilliseconds()
  );
}

/** The zone whose midnight comes first, at least a minute from now. */
function zoneWithMidnightSoon() {
  const candidates = Intl.supportedValuesOf("timeZone")
    .map((zone) => ({ zone, ms: msToMidnight(zone) }))
    .filter(
      ({ ms }) => ms >= MIDNIGHT_MIN_AHEAD_MS && ms <= MIDNIGHT_MAX_AHEAD_MS,
    )
    .sort((one, other) => one.ms - other.ms);
  assert(
    candidates.length > 0,
    "no time zone with midnight within half an hour",
  );
  return candidates[0];
}

async function checkMidnight(context) {
  const original = await timeZoneOf(context);
  const { zone, ms } = zoneWithMidnightSoon();
  const midnightAt = Date.now() + ms;
  await context.socket.call("config/core/update", { time_zone: zone });
  let entityId = null;
  try {
    await sleep(TIMING.runMs);
    const { week } = weekAroundNow(zone);
    ({ entityId } = await context.app.ok("POST", "/api/helpers", {
      type: "schedule",
      name: `${NAME} midnight`,
      settings: { week },
    }));
    await sleep(TIMING.settleMs);
    const before = await context.haRest("GET", `/api/states/${entityId}`);
    assert(before.state === "on", `before midnight: ${before.state}`);

    while (Date.now() < midnightAt + AFTER_MIDNIGHT_MS) {
      const now = await context.haRest("GET", `/api/states/${entityId}`);
      assert(
        now.state === "on",
        `went ${now.state} at ${new Date().toISOString()}`,
      );
      await sleep(POLL_MS);
    }
    const after = await context.haRest("GET", `/api/states/${entityId}`);
    assert(
      after.last_changed === before.last_changed,
      "last_changed moved at midnight",
    );
    return `${zone}, waited ${Math.round((ms + AFTER_MIDNIGHT_MS) / 1000)} s`;
  } finally {
    if (entityId)
      await context.app.request("DELETE", `/api/helpers/${entityId}`);
    await context.socket.call("config/core/update", { time_zone: original });
  }
}
