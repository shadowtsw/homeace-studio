// Checks for "Wert" of a helper (0.18): the row "Value of a helper" of docs/ha-compatibility.md. Each of
// the six kinds is set through the app and compared with HA's own state; then what HA takes and what
// it does not, which core/helpers/helperValueCheck.ts relies on; and that a password helper is still told
// apart by its attribute `mode`, so that its value stays hidden.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

const AREA = "Value of a helper";

export const HELPER_VALUE_CHECKS = [
  {
    area: AREA,
    name: "all six kinds are set through the app",
    run: checkAllKinds,
  },
  {
    area: AREA,
    name: "what HA takes and what it leaves out",
    run: checkHaRules,
  },
  {
    area: AREA,
    name: "the value of a password helper stays hidden",
    run: checkHidden,
  },
];

const HELPERS = {
  input_number: { min: 0, max: 100, step: 5 },
  input_text: { min: 0, max: 100, pattern: "[a-z]+" },
  input_select: { options: ["one", "two"] },
  input_datetime: { has_date: true, has_time: true },
  counter: { initial: 0, step: 2, maximum: 5 },
  timer: { duration: "00:05:00" },
};

/** Creates the helpers, runs `work` with their entity IDs by kind, and deletes them again. */
async function withHelpers({ socket }, work) {
  const ids = {};
  try {
    for (const [kind, settings] of Object.entries(HELPERS)) {
      const name = `HA check value ${kind}`;
      ids[kind] = (
        await socket.call(`${kind}/create`, { name, ...settings })
      ).id;
    }
    await sleep(TIMING.settleMs);
    return await work(
      Object.fromEntries(
        Object.entries(ids).map(([kind, id]) => [kind, `${kind}.${id}`]),
      ),
    );
  } finally {
    for (const [kind, id] of Object.entries(ids)) {
      await socket.call(`${kind}/delete`, { [`${kind}_id`]: id });
    }
  }
}

const stateOf = async ({ haRest }, entityId) =>
  (await haRest("GET", `/api/states/${entityId}`)).state;

async function checkAllKinds(context) {
  const steps = [
    ["input_number", { command: "set", value: 7 }, "7.0"],
    ["input_text", { command: "set", value: "kitchen" }, "kitchen"],
    ["input_select", { command: "set", value: "two" }, "two"],
    [
      "input_datetime",
      { command: "set", value: { date: "2027-02-28", time: "07:30" } },
      "2027-02-28 07:30:00",
    ],
    [
      "input_datetime",
      { command: "set", value: { time: "08:00" } },
      "2027-02-28 08:00:00",
    ],
    ["counter", { command: "set", value: 4 }, "4"],
    ["counter", { command: "increment" }, "5"],
    ["counter", { command: "decrement" }, "3"],
    ["counter", { command: "reset" }, "0"],
    ["timer", { command: "start", value: "00:10:00" }, "active"],
    ["timer", { command: "pause" }, "paused"],
    ["timer", { command: "start" }, "active"],
    ["timer", { command: "cancel" }, "idle"],
  ];

  return withHelpers(context, async (entityIds) => {
    for (const [kind, body, expected] of steps) {
      const entityId = entityIds[kind];
      const answer = await context.app.request(
        "POST",
        `/api/helpers/${entityId}/value`,
        body,
      );
      const state = await stateOf(context, entityId);
      assert(
        answer.status === 200 && state === expected,
        `${kind} ${JSON.stringify(body)}: ${answer.status} ${answer.message}, HA has "${state}"`,
      );
    }
    const missing = await context.app.request(
      "GET",
      "/api/helpers/counter.ha_check_none/value",
    );
    assert(
      missing.status === 404,
      `a missing helper answers ${missing.status}`,
    );

    return `${steps.length} steps`;
  });
}

/** What HA does with a call; the backend's check rests on it. */
async function checkHaRules(context) {
  const call = async (entityId, service, data = {}) => {
    const [domain] = entityId.split(".");
    const payload = {
      domain,
      service,
      service_data: data,
      target: { entity_id: entityId },
    };
    const isRefused = await context.socket.call("call_service", payload).then(
      () => false,
      () => true,
    );
    return `${isRefused ? "refused" : "ok"} ${await stateOf(context, entityId)}`;
  };

  return withHelpers(context, async (ids) => {
    const rules = [
      [
        "a number between two steps",
        ids.input_number,
        "set_value",
        { value: 7 },
        "ok 7.0",
      ],
      [
        "a number above the maximum",
        ids.input_number,
        "set_value",
        { value: 101 },
        "refused 7.0",
      ],
      [
        "a text of its pattern",
        ids.input_text,
        "set_value",
        { value: "abc" },
        "ok abc",
      ],
      [
        "a text too long",
        ids.input_text,
        "set_value",
        { value: "x".repeat(101) },
        "ok abc",
      ],
      // Set first: HA gives a new helper the last value of a deleted one with the same ID
      [
        "an option",
        ids.input_select,
        "select_option",
        { option: "one" },
        "ok one",
      ],
      [
        "a foreign option",
        ids.input_select,
        "select_option",
        { option: "x" },
        "refused one",
      ],
      [
        "a count between two steps",
        ids.counter,
        "set_value",
        { value: 3 },
        "refused 0",
      ],
      ["pausing an idle timer", ids.timer, "pause", {}, "ok idle"],
    ];
    const others = [];
    for (const [name, entityId, service, data, expected] of rules) {
      const answer = await call(entityId, service, data);
      if (answer !== expected)
        others.push(`${name}: "${answer}" instead of "${expected}"`);
    }
    assert(others.length === 0, others.join("; "));

    // Older HAs take a text off its pattern, newer ones keep the old one and answer "ok" all the same
    const url = `/api/helpers/${ids.input_text}/value`;
    const { status, message } = await context.app.request("POST", url, {
      command: "set",
      value: "ABC",
    });
    const text = await stateOf(context, ids.input_text);
    const isTaken = status === 200 && text === "ABC";
    const isNoticed = message === "HELPER_VALUE_NOT_TAKEN" && text === "abc";
    assert(
      isTaken || isNoticed,
      `a text off its pattern: ${status} ${message}, HA has "${text}"`,
    );

    return `${rules.length} rules; HA ${isTaken ? "takes" : "keeps out"} a text off its pattern`;
  });
}

/** HA names the mode in the state; everything that hides the value rests on that (hidden-texts/). */
async function checkHidden(context) {
  const { app, haRest, socket } = context;
  const { id } = await socket.call("input_text/create", {
    name: "HA check value password",
    mode: "password",
  });
  const entityId = `input_text.${id}`;
  try {
    await sleep(TIMING.settleMs);
    await socket.call("call_service", {
      domain: "input_text",
      service: "set_value",
      service_data: { value: "ha-check-hidden" },
      target: { entity_id: entityId },
    });
    const { attributes } = await haRest("GET", `/api/states/${entityId}`);
    assert(attributes.mode === "password", `HA says mode "${attributes.mode}"`);

    const lists = ["/api/entries", "/api/entities?withDisabled=true"];
    for (const path of lists) {
      const text = JSON.stringify(await app.request("GET", path));
      assert(text.includes(entityId), `${path} does not list the helper`);
      assert(!text.includes("ha-check-hidden"), `${path} tells the value`);
    }
    return `${lists.length} lists`;
  } finally {
    await socket.call("input_text/delete", { input_text_id: id });
  }
}
