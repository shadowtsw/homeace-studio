import { definedIn, failsOn, isRead, isStraight } from "./trigger-name-uses";

/**
 * What HA 2026.12.3 said of each formula with `urlaub` unknown, rendered as a template trigger does
 * (lenient, `report_errors`), measured by Session 138 on 21.12.2026: ERROR fails the trigger, the
 * rest renders (with a warning or without).
 */
const MEASURED: [formula: string, fails: boolean][] = [
  ["{{ urlaub > 1 }}", true],
  ["{{ 1 < urlaub }}", true],
  ["{{ urlaub * 2 }}", true],
  ["{{ - urlaub }}", true],
  ["{{ urlaub.x }}", true],
  ["{{ urlaub[0] }}", true],
  ["{{ urlaub | float(0) > 1 }}", true],
  ["{{ urlaub | int(0) > 1 }}", true],
  ["{{ urlaub | default(0) > 1 }}", false],
  ["{{ not urlaub }}", false],
  ["{{ urlaub == 'on' }}", false],
  ["{{ 'x' ~ urlaub }}", false],
];

describe("how a trigger's formula uses a name HA does not know (0.17.3, Fund 101)", () => {
  it.each(MEASURED)("%s fails there: %s, as HA measured", (formula, fails) => {
    expect(failsOn(formula, "urlaub")).toBe(fails);
  });

  it("a formula with and, or, if or a loop goes where the home's state sends it", () => {
    expect(isStraight("{{ states('sensor.t') | float(0) > urlaub }}")).toBe(true);
    expect(isStraight("{%- set t = 2 -%}{{ t > urlaub }}")).toBe(true);
    expect(isStraight("{{ is_state('input_boolean.x', 'on') and urlaub > 1 }}")).toBe(false);
    expect(isStraight("{{ 1 if urlaub > 1 else 0 }}")).toBe(false);
    expect(isStraight("{% for x in [1] %}{{ x }}{% endfor %}")).toBe(false);
    // A word in a text is no branch
    expect(isStraight("{{ states('sensor.and_or') == 'if' }}")).toBe(true);
  });

  it("names the formula defines itself, and places that read no value", () => {
    expect([...definedIn("{% set a, b = 1, 2 %}{% for c in x %}{% endfor %}")]).toEqual(
      expect.arrayContaining(["a", "b", "c", "loop"]),
    );
    expect(definedIn("{% macro m(d, e=1) %}{% endmacro %}").has("d")).toBe(true);
    expect(isRead("{{ states.sensor.urlaub }}", "urlaub")).toBe(false);
    expect(isRead("{{ x | urlaub }}", "urlaub")).toBe(false);
    expect(isRead("{{ urlaub(1) }}", "urlaub")).toBe(false);
    expect(isRead("{{ f(urlaub=1) }}", "urlaub")).toBe(false);
    expect(isRead("{{ 'urlaub' > 1 }}", "urlaub")).toBe(false);
    expect(isRead("{{ urlaub == 1 }}", "urlaub")).toBe(true);
  });
});
