import { hidesRecordOf } from "../hidden-texts/hidden-text";
import {
  hiddenValuesInRun,
  shownError,
  shownStepResult,
  shownTriggerStates,
} from "./hidden-run-values";

const PIN = "input_text.pin";
const NOTE = "input_text.note";
const hides = hidesRecordOf([
  { entity_id: PIN, state: "1234", attributes: { mode: "password" } },
  { entity_id: NOTE, state: "Hi", attributes: { mode: "text" } },
]);

const asksFor = (condition: Record<string, unknown>) => ({
  triggers: [],
  conditions: [condition],
  actions: [],
});
const STEP = "condition/0/entity_id/0";
const compared = { result: false, state: "1234", wanted_state: "9999" };

const changeOf = ({ entityId, mode }: { entityId: string; mode: string }) => ({
  entityId,
  from: { state: "0000", attributes: { mode } },
  to: { state: "1234", attributes: { mode } },
});

describe("shownTriggerStates", () => {
  const states = (entityId: string, mode: string) =>
    shownTriggerStates({ trigger: changeOf({ entityId, mode }), hides });

  it("says that the value stays hidden, and shows that of an open text", () => {
    expect(states(PIN, "password")).toEqual({ from: null, to: null, isStateHidden: true });
    expect(states(NOTE, "text")).toEqual({ from: "0000", to: "1234" });
  });

  it("goes by the mode the helper had when it started the run", () => {
    expect(states(NOTE, "password")).toEqual({ from: null, to: null, isStateHidden: true });
  });

  it("goes on telling that it was not available", () => {
    const from = { state: "unavailable", attributes: {} };
    const to = { state: "1234", attributes: { mode: "password" } };
    expect(shownTriggerStates({ trigger: { entityId: PIN, from, to }, hides })).toEqual({
      from: "unavailable",
      to: null,
      isStateHidden: true,
    });
  });
});

describe("shownStepResult", () => {
  const shown = (condition: Record<string, unknown>, result: Record<string, unknown> = compared) =>
    shownStepResult({ path: STEP, result, config: asksFor(condition), hides });

  it("leaves out what a condition compared with a password helper, on both sides", () => {
    expect(shown({ condition: "state", entity_id: PIN, state: "9999" })).toEqual({
      result: false,
      state: "",
      isStateHidden: true,
    });
  });

  it("leaves it out when another entity is compared with the helper's value", () => {
    const condition = { condition: "state", entity_id: "sensor.typed", state: PIN };
    expect(shown(condition)).toMatchObject({ state: "", isStateHidden: true });
  });

  it("shows what was compared with an open text, and with anything else in the same flow", () => {
    expect(shown({ condition: "state", entity_id: NOTE, state: "9999" })).toEqual(compared);

    const config = {
      ...asksFor({ condition: "state", entity_id: "light.desk", state: "on" }),
      actions: [{ condition: "state", entity_id: PIN, state: "9999" }],
    };
    const lamp = { result: true, state: "on", wanted_state: "on" };
    expect(shownStepResult({ path: STEP, result: lamp, config, hides })).toEqual(lamp);
  });

  it("hides it when the block cannot be found in a flow with a password helper", () => {
    const config = asksFor({ or: [{ condition: "state", entity_id: PIN, state: "9999" }] });
    const path = "condition/0/conditions/0/entity_id/0";
    expect(shownStepResult({ path, result: compared, config, hides })).toMatchObject({ state: "" });
  });

  it("hands on only what the page reads, never a service call or a trigger's states", () => {
    const service = { params: { service_data: { value: "1234" } }, running_script: false };
    expect(shown({ condition: "state", entity_id: PIN }, service)).toEqual({});

    const wait = {
      completed: true,
      remaining: 12.5,
      trigger: { idx: "0", id: "0", to_state: { state: "1234" } },
    };
    expect(shown({ condition: "state", entity_id: PIN }, { wait })).toEqual({
      wait: { completed: true, remaining: 12.5, trigger: { idx: "0", id: "0" } },
    });
    const odd = { completed: false, remaining: "1234", trigger: null };
    expect(shown({ condition: "state", entity_id: PIN }, { wait: odd })).toEqual({
      wait: { completed: false, remaining: null, trigger: null },
    });
  });
});

describe("shownError", () => {
  const error = `In 'numeric_state' condition: entity ${PIN} state '12'34' cannot be processed as a number`;

  it("leaves out what HA quotes in a flow with a password helper", () => {
    const shown = shownError({ error, config: null, hides, values: [] });

    expect(shown).toEqual({
      error: `In 'numeric_state' condition: entity ${PIN} state '…' cannot be processed as a number`,
      isErrorHidden: true,
    });
  });

  it("keeps the error of a flow without one, also when it only sets a text helper", () => {
    const config = { actions: [{ action: "input_text.set_value", target: { entity_id: NOTE } }] };
    const other = "Service 'light.turn_onn' not found";

    expect(shownError({ error: other, config, hides, values: [] })).toEqual({ error: other });
    expect(shownError({ error: null, config, hides, values: [] })).toEqual({ error: null });
  });

  it("says that a part was left out only when one was, not for every flow with such a helper", () => {
    const config = { actions: [{ action: "notify.me", data: { message: PIN } }] };
    const whole = "Entity light.desk is unavailable";

    expect(shownError({ error: whole, config, hides, values: ["1234"] })).toEqual({ error: whole });
  });

  it("keeps saying so when the error comes by a second time", () => {
    const before = { error: "Value … is outside", isErrorHidden: true as const };

    expect(shownError({ ...before, config: null, hides, values: [] })).toEqual(before);
  });

  it("leaves out a value we know without quotes, also when nothing names the helper", () => {
    const known = (text: string, config: unknown) =>
      shownError({ error: text, config, hides, values: ["1234"] }).error;

    expect(known("Value 1234 for number.x is outside valid range 0 - 100", null)).toBe(
      "Value … for number.x is outside valid range 0 - 100",
    );
    // A script that got the value as a field; the word that helps to fix it stays
    const config = { sequence: [{ action: "light.turn_on" }] };
    expect(known("'code' int got invalid input '1234'", config)).toBe(
      "'code' int got invalid input '…'",
    );
  });
});

describe("hiddenValuesInRun", () => {
  const steps = [{ path: STEP, result: compared }];
  const triggerOf = (entityId: string, mode: string) => changeOf({ entityId, mode });

  it("finds what the trigger went from and to and what a condition compared", () => {
    const config = asksFor({ condition: "state", entity_id: PIN, state: "9999" });
    const trigger = triggerOf(PIN, "password");

    expect(hiddenValuesInRun({ trigger, steps, config, hides })).toEqual([
      "0000",
      "1234",
      "1234",
      "9999",
    ]);
  });

  it("finds none with an open text helper or without a trigger", () => {
    const config = asksFor({ condition: "state", entity_id: NOTE, state: "9999" });
    const trigger = triggerOf(NOTE, "text");

    expect(hiddenValuesInRun({ trigger, steps, config, hides })).toEqual([]);
    expect(hiddenValuesInRun({ trigger: null, steps: [], config, hides })).toEqual([]);
  });
});
