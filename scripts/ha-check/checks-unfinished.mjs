// Checks for steps that are not filled in (0.17.2): HA saves a blueprint with a template that has no
// formula and then loads no automation on it. The app refuses exactly what every HA refuses, asks HA
// (`validate_config`) before it writes a version, and a version saved so before blocks nothing.
// Rule: core/blueprints/recipe/unfinished.ts, docs/features/blueprints.md (Rules).

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TIMING } from "./constants.mjs";

const AREA = "Unfinished steps";
const DOMAIN = "automation";
const CONFIG = "/api/config/automation/config/ha_check_unfinished";
const UNAVAILABLE = "unavailable";
const TEMPLATE = { condition: "template" };
const SUN = { entity_id: "sun.sun" };

/** Every HA since 2025.8 refuses these, and so does the app before it saves. */
const REFUSED = {
  triggers: [
    { trigger: "state" },
    { trigger: "numeric_state", ...SUN },
    { trigger: "numeric_state", above: 3 },
    { trigger: "time" },
    { trigger: "time_pattern" },
    { trigger: "sun" },
    { trigger: "template" },
    { trigger: "template", value_template: null },
    { trigger: "event" },
    { trigger: "homeassistant" },
    { trigger: "tag" },
    { trigger: "conversation" },
    { trigger: "zone", entity_id: "person.ha_check" },
    { trigger: "calendar" },
    { trigger: "webhook" },
  ],
  conditions: [
    { condition: "state", ...SUN },
    { condition: "state", state: "on" },
    { condition: "numeric_state", ...SUN },
    { condition: "time" },
    { condition: "sun" },
    TEMPLATE,
    { ...TEMPLATE, enabled: false },
    { condition: "zone", zone: "zone.home" },
    { condition: "trigger" },
    { condition: "or", conditions: [TEMPLATE] },
  ],
  actions: [
    { delay: null },
    { wait_template: null },
    { wait_for_trigger: [{ trigger: "state" }] },
    { if: [TEMPLATE], then: [] },
    { choose: [{ conditions: [TEMPLATE], sequence: [] }] },
    { repeat: { sequence: [] } },
    { parallel: [{ sequence: [{ condition: "state" }] }] },
  ],
};

/**
 * Refused as well, but only saved, not asked: HA 2025.8 falls over the short form ("unknown_error"),
 * and run.mjs counts that as a command the app got wrong.
 */
const REFUSED_SHORT = { conditions: [{ not: [TEMPLATE] }] };

/** Every HA since 2025.8 takes these: the app must not be stricter. */
const TAKEN = {
  triggers: [
    { trigger: "time", at: null },
    { trigger: "event", event_type: null },
    { trigger: "tag", tag_id: null },
    { trigger: "template", value_template: "" },
  ],
  conditions: [
    { condition: "trigger", id: null },
    { condition: "time", weekday: null },
    { condition: "template", value_template: "" },
    { condition: "state", ...SUN, attribute: "elevation", state: null },
    { condition: "state", ...SUN, state: "" },
  ],
  actions: [
    { action: "light.turn_on" },
    { action: "light.turn_on", target: {} },
    { if: [], then: [] },
    { stop: null },
    { delay: 0 },
  ],
};

export const UNFINISHED_CHECKS = [
  {
    area: AREA,
    name: "what the app refuses, HA refuses when asked and when saving; what HA takes, the app takes",
    run: checkRule,
  },
  {
    area: AREA,
    name: "a flow without its actions, a missing value and broken variables count as refused as well",
    run: checkBesideSteps,
  },
  {
    area: AREA,
    name: "app: a version HA would not load is not saved and everyone keeps running",
    run: checkRefusedVersion,
  },
  {
    area: AREA,
    name: "app: a version unfinished since before is repaired by the next save, nobody stands still",
    run: checkRepair,
  },
  {
    area: AREA,
    name: "app: an unused copy of an unfinished version can be deleted, one a flow stands still on not",
    run: checkLeftOver,
  },
];

const listsWith = (list, step) => ({ triggers: [], conditions: [], actions: [], [list]: [step] });
const casesOf = (table) =>
  Object.entries(table).flatMap(([list, steps]) => steps.map((step) => ({ list, step })));

/** HA's answer to `validate_config`; a check HA itself fell over counts as refused, like loading. */
async function isTaken(context, lists) {
  const answer = await context.socket.call("validate_config", lists).catch(() => null);
  return answer !== null && Object.values(answer).every((item) => item.valid);
}

async function checkRule(context) {
  const wrong = [];
  const cases = [
    ...casesOf(REFUSED).map((item) => ({ ...item, expected: false })),
    ...casesOf(REFUSED_SHORT).map((item) => ({ ...item, expected: false, isOnlySaved: true })),
    ...casesOf(TAKEN).map((item) => ({ ...item, expected: true })),
  ];
  for (const { list, step, expected, isOnlySaved } of cases) {
    const flow = listsWith(list, step);
    const asked = isOnlySaved ? expected : await isTaken(context, flow);
    const saved = await context
      .haRest("POST", CONFIG, { alias: "Check unfinished", ...flow })
      .then(() => true)
      .catch(() => false);
    if (saved) await context.haRest("DELETE", CONFIG);
    const made = await context.app.request("POST", "/api/blueprints/own", {
      recipe: recipeOf("HA check rule", flow),
    });
    if (made.data?.path) await remove(context, made.data.path);
    const app = made.status < 400;
    const isOurs = made.message === "BLUEPRINT_UNFINISHED";

    if (asked !== expected || saved !== expected || app !== expected || (!app && !isOurs)) {
      const said = `HA asked ${asked}, saved ${saved}, app ${made.status} ${made.message}`;
      wrong.push(`${JSON.stringify(step)}: ${said}`);
    }
  }
  assert(wrong.length === 0, wrong.join(" | "));
  return `${cases.length} steps`;
}

/** What the app takes for refused without asking HA about a step (flow-check.service.ts). */
async function checkBesideSteps(context) {
  const takes = (body) =>
    context
      .haRest("POST", CONFIG, { alias: "Check unfinished", ...body })
      .then(() => true)
      .catch(() => false);
  const stop = [{ stop: "" }];
  const found = {
    "without actions": await takes({ triggers: [], conditions: [] }),
    "without triggers": await takes({ actions: stop }),
    "variables no mapping": await takes({ triggers: [], actions: stop, variables: ["a"] }),
    "variables as a step": await isTaken(context, { actions: [{ variables: ["a"] }] }),
    "good variables": await takes({ triggers: [], actions: stop, variables: { a: "{{ 1 }}" } }),
  };
  await context.haRest("DELETE", CONFIG).catch(() => null);
  const taken = Object.keys(found).filter((name) => found[name]);
  assert(taken.join() === "good variables", `HA takes: ${JSON.stringify(found)}`);
}

async function checkRefusedVersion(context) {
  const own = await ownWith(context, "HA check refused", ["A"]);
  try {
    // A kind no Home Assistant has: the app's rule says nothing, HA does
    const odd = recipeOf(own.name, flowOf([{ condition: "ha_check_no_such_kind" }]));
    const refused = await own.save(odd, []);
    const params = JSON.stringify(refused.data?.params);
    const isNamed = params?.includes(own.ids.A) && params.includes("conditions");
    assert(
      refused.status === 409 && refused.message === "BLUEPRINT_GOES_ALONG_REFUSED" && isNamed,
      `${refused.status} ${refused.message} ${params}`,
    );
    const unfinished = await own.save(recipeOf(own.name, flowOf([TEMPLATE])), []);
    assert(unfinished.message === "BLUEPRINT_UNFINISHED", `template: ${unfinished.message}`);
    assert((await own.state("A")) === "on", `A is ${await own.state("A")}`);

    // Nobody goes along: saved, and moving there says HA's reason instead of "use_blueprint"
    await expectOk(own.save(odd, [own.ids.A]));
    const move = await context.app.request("POST", `/api/blueprints/flows/${own.ids.A}/move`, {
      number: 2,
      values: {},
    });
    const reason = String(move.data?.params?.reason);
    assert(
      move.message === "FLOW_INVALID" && !reason.includes("use_blueprint"),
      `move: ${move.message} ${reason}`,
    );
    assert((await own.state("A")) === "on", `A is ${await own.state("A")} after the move`);
    return reason;
  } finally {
    await own.clean();
  }
}

/** What the owner ran into: version 2 unfinished on the file, A and B on it, one switched off. */
async function checkRepair(context) {
  const own = await ownWith(context, "HA check repair", ["A", "B"]);
  try {
    await context.haRest("POST", "/api/services/automation/turn_off", { entity_id: own.ids.B });
    await until("B off", async () => (await own.state("B")) === "off");
    await own.breakOutside();
    await until("both unavailable", async () => (await own.states()) === "unavailable,unavailable");
    const why = await standStillOf(context, own.ids.A);
    assert(why?.reason === "unfinished" && why.step?.kind === "template", JSON.stringify(why));

    const good = recipeOf(own.name, flowOf([]));
    const plan = await own.plan(good);
    const stuck = plan.rows.filter((row) => row.stuck && row.refusal === null);
    assert(stuck.length === 2, `the dialog's rows: ${JSON.stringify(plan.rows)}`);
    const kept = await own.save(good, [own.ids.A]);
    assert(kept.message === "BLUEPRINT_CANNOT_STAY", `A as staying: ${kept.message}`);
    assert((await own.files()).length === 1, `files: ${await own.files()}`);

    await expectOk(own.save(good, []));
    await until("A on, B off again", async () => (await own.states()) === "on,off");
    assert((await own.files()).length === 1, `files after: ${await own.files()}`);
  } finally {
    await own.clean();
  }
}

async function checkLeftOver(context) {
  const own = await ownWith(context, "HA check left over", ["A"]);
  const copy = own.path.replace(".yaml", "_v1.yaml");
  try {
    // A stays on version 1, whose copy then breaks by hand
    await expectOk(own.save(recipeOf(own.name, { ...flowOf([]), mode: "restart" }), [own.ids.A]));
    assert((await own.files()).includes(copy), `files: ${await own.files()}`);
    await own.breakOutside(copy);
    await until("A unavailable", async () => (await own.state("A")) === UNAVAILABLE);
    const used = await remove(context, copy);
    assert(used.message === "BLUEPRINT_IN_USE", `in use: ${used.status} ${used.message}`);

    // Moved on, it runs again and the broken copy can go
    const move = await context.app.ok("POST", `/api/blueprints/flows/${own.ids.A}/move`, {
      number: 2,
      values: {},
    });
    assert(move.unusedCopy === copy, `left over: ${move.unusedCopy}`);
    await until("A on", async () => (await own.state("A")) === "on");
    const gone = await until("the copy deleted", async () => {
      const answer = await remove(context, copy);
      return answer.status < 400 ? answer : null;
    });
    return gone.message;
  } finally {
    await own.clean();
  }
}

// #region Helpers

const flowOf = (conditions) => ({
  triggers: [{ trigger: "event", event_type: "homeace_ha_check_never" }],
  conditions,
  actions: [{ stop: "" }],
});

function recipeOf(name, flow) {
  return {
    formatVersion: 1,
    domain: DOMAIN,
    name,
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: [],
    sections: [],
    flow,
  };
}

const refOf = (path) => `domain=${DOMAIN}&path=${encodeURIComponent(path)}`;
const remove = (context, path) => context.app.request("DELETE", `/api/blueprints?${refOf(path)}`);

async function expectOk(asked) {
  const answer = await asked;
  const data = JSON.stringify(answer.data ?? "");
  assert(answer.status < 400, `${answer.status} ${answer.message} ${data}`);
  return answer.data;
}

/** Why the check-up says this one stands still. */
async function standStillOf(context, entityId) {
  return until(`${entityId} in the check-up`, async () => {
    const { findings } = await context.app.ok("GET", "/api/checkup");
    const found = findings.find((item) => item.entityId === entityId && item.kind === "standStill");
    return found?.blueprint ?? null;
  });
}

/** An own blueprint made through the app, with one automation per letter on it. */
async function ownWith(context, name, letters) {
  const { app, haRest, socket } = context;
  const { path } = await app.ok("POST", "/api/blueprints/own", {
    recipe: recipeOf(name, flowOf([])),
  });
  const ids = {};
  for (const letter of letters) {
    const body = { domain: DOMAIN, path, name: `${name} ${letter}`, values: {} };
    ids[letter] = (await app.ok("POST", "/api/blueprints/flows", body)).entityId;
  }
  const state = async (letter) =>
    (await haRest("GET", `/api/states/${ids[letter]}`).catch(() => null))?.state ?? "gone";
  const plan = (recipe) =>
    app.ok("POST", "/api/blueprints/own/plan", { domain: DOMAIN, path, recipe, checkFlows: true });
  const files = async () =>
    Object.keys(await socket.call("blueprint/list", { domain: DOMAIN })).filter((file) =>
      file.startsWith(path.replace(".yaml", "")),
    );

  return {
    name,
    path,
    ids,
    plan,
    files,
    state,
    states: async () => (await Promise.all(letters.map(state))).join(),
    async save(recipe, stayOn) {
      const { dropping } = await plan(recipe);
      const body = { domain: DOMAIN, path, recipe, note: "", stayOn, allowDrop: dropping };
      return app.request("PUT", "/api/blueprints/own", { ...body, language: "en" });
    },
    /** An empty template in the file, the way a version saved up to 0.17.1 has it. */
    breakOutside: (file = path) =>
      socket.call("blueprint/save", {
        domain: DOMAIN,
        path: file,
        yaml: JSON.stringify({ blueprint: { name, domain: DOMAIN }, ...flowOf([TEMPLATE]) }),
        allow_override: true,
      }),
    async clean() {
      for (const id of Object.values(ids)) await app.request("DELETE", `/api/flows/${id}`);
      await until(`${path} deleted`, async () => (await remove(context, path)).status < 400);
    },
  };
}

/** Asks until `read` answers something. */
async function until(what, read) {
  for (const end = Date.now() + TIMING.checkupMs; Date.now() < end; ) {
    const answer = await read();
    if (answer) return answer;
    await sleep(TIMING.settleMs);
  }
  throw new Error(`timed out waiting for: ${what}`);
}
// #endregion
