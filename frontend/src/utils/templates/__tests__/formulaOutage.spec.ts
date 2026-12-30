import { describe, expect, it } from "vitest";

import { outageOf } from "../formulaOutage";

const ID = "sensor.t";

describe("what a formula does while its entity is out (measured on HA 2025.8.0 and 2026.12.3)", () => {
  it.each([
    ["{{ states('sensor.t') | float }}", [{ kind: "stops", entityId: ID }]],
    ['{{ states("sensor.t")|int + 5 }}', [{ kind: "stops", entityId: ID }]],
    ["{{ states('sensor.t') | float() }}", [{ kind: "stops", entityId: ID }]],
    ["{{ states('sensor.t') | float(0) }}", [{ kind: "default", value: "0" }]],
    ["{{ states('sensor.t') | int(default=20) }}", [{ kind: "default", value: "20" }]],
    ["{{ states('sensor.t') }}", [{ kind: "word", entityId: ID }]],
    ["{{ 'Es sind ' ~ states('sensor.t') ~ ' Grad' }}", [{ kind: "word", entityId: ID }]],
    ["{{ is_state('sensor.t', 'on') }}", [{ kind: "no", entityId: ID }]],
    ["{{ is_state('sensor.t', 'off') }}", [{ kind: "no", entityId: ID }]],
  ])("%s", (text, lines) => {
    expect(outageOf(text)).toEqual(lines);
  });

  it("ends the run where HA takes only a number, also for a state sent as it is", () => {
    const text = "{{ states('sensor.t') }}{{ states('sensor.t') | float }}";

    expect(outageOf(text, { isNumberOnly: true })).toEqual([{ kind: "stops", entityId: ID }]);
  });

  it("ends the run as well where HA takes no word (yes/no, a time)", () => {
    expect(outageOf("{{ states('sensor.t') }}", { isWordRefused: true })).toEqual([
      { kind: "stops", entityId: ID },
    ]);
  });

  it("does not even start where the formula is worked out before the first step", () => {
    const use = { isNumberOnly: true, isBeforeRun: true };

    expect(outageOf("{{ states('sensor.t') | float }}", use)).toEqual([
      { kind: "noStart", entityId: ID },
    ]);
    // The word itself goes into the variable; the step that needs a number stops then
    expect(outageOf("{{ states('sensor.t') }}", use)).toEqual([{ kind: "stops", entityId: ID }]);
  });

  it("names each thing once, in the order it stands", () => {
    const text =
      "{% if is_state('switch.a', 'on') %}{{ states('sensor.t') | float * (states('sensor.t') | float) }}{% endif %}";

    expect(outageOf(text)).toEqual([
      { kind: "no", entityId: "switch.a" },
      { kind: "stops", entityId: ID },
    ]);
  });

  it.each([
    // It asks for the outage itself
    "{{ states('sensor.t') | float if has_value('sensor.t') else 5 }}",
    "{{ 0 if states('sensor.t') == 'unavailable' else states('sensor.t') | float }}",
    // The default is computed, the state goes through something else, or nothing is read
    "{{ states('sensor.t') | float(fallback) }}",
    "{{ states('sensor.t') | upper }}",
    "{{ 5 + 5 }}",
    "{{ trigger.to_state.state | float }}",
    "",
  ])("says nothing it does not know: %s", (text) => {
    expect(outageOf(text)).toEqual([]);
  });
});
