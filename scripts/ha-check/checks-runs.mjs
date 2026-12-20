// Checks for "Run" on automations and scripts (0.17.2): started means started, however long the run takes,
// and a start HA refuses is said as refused. HA answers both alike, see docs/api.md (POST …/run). The same
// result is expected on every HA; before 2026.12.3 HA never answers a refused `script.turn_on`.

import { sleep } from "../devtools.mjs";
import { assert } from "./checks.mjs";
import { TEST_DATA, TIMING } from "./constants.mjs";

const { id, name, longRunS } = TEST_DATA.runs;
const DONE = "200 ENTRY_ACTION_DONE";
const REFUSED = "409 ENTRY_ALREADY_RUNNING";
const NOT_STARTED = "409 ENTRY_NOT_STARTED";
/** Longer than any of these runs starts or is refused, shorter than the app's own limit of 15 s. */
const ANSWER_LIMIT_MS = 10_000;

const FLOWS = {
  automation: {
    path: `/api/config/automation/config/${id}`,
    config: (actions, more) => ({ alias: name, triggers: [], conditions: [], actions, ...more }),
  },
  script: {
    path: `/api/config/script/config/${id}`,
    config: (sequence, more) => ({ alias: name, sequence, ...more }),
  },
};

export const RUN_CHECKS = Object.keys(FLOWS)
  .flatMap((kind) => [
    {
      area: "Run",
      name: `${kind}: a long run counts as started at once, a second start as refused`,
      run: (context) => withFlow(context, { kind, more: { mode: "single" } }, checkSingle),
    },
    {
      area: "Run",
      name: `${kind}: the queue takes a start, at its limit it refuses; "restart" takes every one`,
      run: async (context) => {
        await withFlow(context, { kind, more: { mode: "queued", max: 2 } }, checkQueue);
        await withFlow(context, { kind, more: { mode: "restart" } }, checkRestart);
      },
    },
    {
      area: "Run",
      name: `${kind}: of two starts in the same moment one runs and one is refused`,
      run: (context) => withFlow(context, { kind, more: { mode: "single" } }, checkSameMoment),
    },
  ])
  .concat([
    { area: "Run", name: "a script under another entity ID", run: checkRenamedScript },
    {
      area: "Run",
      name: "a script whose variables fail says HA's reason",
      run: checkFailingVariables,
    },
    {
      area: "Run",
      name: "an automation whose variables fail was not started",
      run: checkFailingAutomation,
    },
    {
      area: "Run",
      name: "an automation HA could not load was not started",
      run: checkNotLoaded,
    },
  ]);

/** Saves the flow, hands it over once HA and the app know it, and deletes it. */
async function withFlow(context, { kind, more, stored }, check) {
  const { path, config } = FLOWS[kind];
  const longRun = [{ delay: { seconds: longRunS } }];
  await context.haRest("POST", path, stored ?? config(longRun, more));

  try {
    const entityId = await until(`${kind} "${name}" in HA and the app`, async () => {
      const entries = await context.app.ok("GET", "/api/entries");
      const entry = entries.find((item) => item.name === name && item.kind === kind);
      return entry && (await stateOf(context, entry.entityId)) ? entry.entityId : null;
    });
    return await check({
      context,
      entityId,
      press: () => press(context, entityId),
      state: () => stateOf(context, entityId),
    });
  } finally {
    await context.haRest("DELETE", path);
    // HA ends the runs and takes the entity away in the background; the next check uses the name again
    await until(`${kind} "${name}" gone`, async () => {
      const states = await context.haRest("GET", "/api/states");
      return states.every((state) => state.attributes.friendly_name !== name);
    });
  }
}

/** Presses "Run" in the app: "<status> <message>", how long it took and the data of the answer. */
async function press(context, entityId) {
  const began = Date.now();
  const { status, message, data } = await context.app.request(
    "POST",
    `/api/entries/${entityId}/run`,
  );
  return { text: `${status} ${message}`, ms: Date.now() - began, data };
}

async function checkSingle({ press: run, state }) {
  const first = await run();
  const running = await state();
  assert(first.text === DONE && first.ms < ANSWER_LIMIT_MS, `first start: ${said(first)}`);
  assert(running.attributes.current === 1, `it does not run: ${running.attributes.current}`);

  const second = await run();
  const after = await state();
  assert(second.text === REFUSED && second.ms < ANSWER_LIMIT_MS, `second start: ${said(second)}`);
  assert(second.data?.params?.name === name, `named: ${JSON.stringify(second.data)}`);
  assert(
    after.attributes.last_triggered === running.attributes.last_triggered,
    "HA did start it a second time",
  );
  return `started after ${first.ms} ms, refused after ${second.ms} ms`;
}

async function checkQueue({ press: run, state }) {
  const answers = [await run(), await run(), await run()];
  const { attributes } = await state();
  assert(attributes.current === 2, `${attributes.current} runs instead of 2`);
  assert(
    answers.map((answer) => answer.text).join(", ") === [DONE, DONE, REFUSED].join(", "),
    `queue of 2: ${answers.map(said).join(", ")}`,
  );
}

async function checkRestart({ press: run, state }) {
  const first = await run();
  const before = await state();
  const second = await run();
  const after = await state();
  assert(first.text === DONE && second.text === DONE, `restart: ${said(first)}, ${said(second)}`);
  assert(after.attributes.current === 1, `${after.attributes.current} runs instead of 1`);
  assert(
    before.attributes.last_triggered !== after.attributes.last_triggered,
    "HA did not start it again",
  );
}

async function checkSameMoment({ press: run, state }) {
  const answers = await Promise.all([run(), run()]);
  const { attributes } = await state();
  const texts = answers.map((answer) => answer.text).sort();
  assert(attributes.current === 1, `${attributes.current} runs instead of 1`);
  assert(texts.join(", ") === [DONE, REFUSED].join(", "), answers.map(said).join(", "));
}

/** The app runs a script by its key, which stays when the entity gets another ID. */
async function checkRenamedScript(context) {
  return withFlow(context, { kind: "script" }, async ({ entityId }) => {
    const newEntityId = `${entityId}_renamed`;
    await context.socket.call("config/entity_registry/update", {
      entity_id: entityId,
      new_entity_id: newEntityId,
    });
    await until(`${newEntityId} in HA`, () => stateOf(context, newEntityId));

    const answer = await press(context, newEntityId);
    const { state } = await stateOf(context, newEntityId);
    assert(answer.text === DONE && state === "on", `${said(answer)}, state ${state}`);
    return newEntityId;
  });
}

async function checkFailingVariables(context) {
  const more = { variables: { broken: "{{ not_there.too }}" } };
  return withFlow(context, { kind: "script", more }, async ({ press: run }) => {
    const answer = await run();
    const reason = String(answer.data?.params?.reason);
    assert(answer.text === "400 ENTRY_UPDATE_REFUSED", said(answer));
    assert(reason.includes("not_there"), `reason: ${reason}`);
    return reason;
  });
}

/** HA answers these like a finished run and has the reason only in its log. */
async function checkFailingAutomation(context) {
  const more = { variables: { broken: "{{ not_there.too }}" } };
  return withFlow(context, { kind: "automation", more }, async ({ press: run, state }) => {
    // HA gives an automation made anew under the same ID its last run back
    const lastRun = async () => (await state()).attributes.last_triggered;
    const before = await lastRun();
    const answer = await run();
    const after = await lastRun();
    assert(answer.text === NOT_STARTED && answer.data?.params?.name === name, said(answer));
    assert(after === before, `HA did start it: ${before} → ${after}`);
  });
}

/**
 * The blueprint it runs on gets a step without its required value: HA saves that, cannot load the
 * automation any more and shows it as "unavailable".
 */
async function checkNotLoaded(context) {
  const blueprint = { domain: "automation", path: `${id}/not_loaded.yaml` };
  const save = (steps) =>
    context.socket.call("blueprint/save", {
      ...blueprint,
      yaml: JSON.stringify({
        blueprint: { name, domain: blueprint.domain, input: {} },
        triggers: [],
        conditions: steps,
        actions: [],
      }),
      allow_override: true,
    });
  await save([]);

  const stored = { alias: name, use_blueprint: { path: blueprint.path, input: {} } };
  try {
    return await withFlow(
      context,
      { kind: "automation", stored },
      async ({ press: run, state }) => {
        const before = await run();
        assert(before.text === DONE, `it does not run before: ${said(before)}`);

        await save([{ condition: "template" }]);
        await until(`"${name}" unavailable`, async () => (await state())?.state === "unavailable");
        const answer = await run();
        assert(answer.text === NOT_STARTED && answer.ms < ANSWER_LIMIT_MS, said(answer));
        return `said after ${answer.ms} ms`;
      },
    );
  } finally {
    await context.socket.call("blueprint/delete", blueprint);
  }
}

function said({ text, ms, data }) {
  return `${text} after ${ms} ms${data ? ` ${JSON.stringify(data)}` : ""}`;
}

/** Null while HA has no state for it. */
async function stateOf(context, entityId) {
  return context.haRest("GET", `/api/states/${entityId}`).catch(() => null);
}

/** Asks until `read` answers something. */
async function until(what, read) {
  for (const end = Date.now() + TIMING.checkupMs; Date.now() < end;) {
    const answer = await read();
    if (answer) return answer;
    await sleep(TIMING.settleMs);
  }
  throw new Error(`timed out waiting for: ${what}`);
}
