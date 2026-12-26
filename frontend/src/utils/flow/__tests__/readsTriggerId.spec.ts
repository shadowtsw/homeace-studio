import { describe, expect, it } from "vitest";

import type { FlowChange } from "@/types/editor";

import { readsTriggerId } from "../ownTriggerIds";
import { applyEditorChange } from "../triggerIdFollow";

const ID = "Flur · press_release";

/** Formulas that may hand the trigger's ID on: then HomeAce never renames it (review K1). */
const READING = [
  "{{ trigger.id }}",
  "{{ trigger['id'] }}",
  '{{ trigger["id"] }}',
  "{{ trigger . id == 'x' }}",
  "{{ trigger [ 'id' ] }}",
  "{{ trigger.get('id') }}",
  "{% if trigger.id.startswith('Flur') %}on{% endif %}",
  "{{ wait.trigger.id }}",
  // The whole trigger: a script or a variable reads its ID later
  "{{ trigger }}",
  "{% set t = trigger %}{{ t.id }}",
  "{{ trigger | attr('id') }}",
  "{{ trigger.items() | list }}",
  "{{ trigger[key] }}",
  "{{ trigger.get(key) }}",
];

/** Formulas that read one other field of the trigger, or no trigger at all. */
const NOT_READING = [
  "{{ trigger.to_state.state }}",
  "{{ trigger['to_state'].state }}",
  "{{ trigger.get('to_state') }}",
  "{{ trigger.idx }}",
  "{{ trigger.platform == 'event' }}",
  "{{ trigger_count + 1 }}",
  "{{ retriggered }}",
  "{{ states('sensor.hall') }}",
];

describe("readsTriggerId: which formulas read the trigger's ID (Fund 33, review K1)", () => {
  it.each(READING)("reads it: %s", (text) => {
    expect(readsTriggerId({ templates: [text], id: ID })).toBe(true);
  });

  it.each(NOT_READING)("does not read it: %s", (text) => {
    expect(readsTriggerId({ templates: [text], id: ID })).toBe(false);
  });

  it("reads it when a formula names the ID itself", () => {
    expect(readsTriggerId({ templates: [`{{ is_state('input_text.x', '${ID}') }}`], id: ID })).toBe(
      true,
    );
  });

  it("keeps the ID of a copy whose script gets the whole trigger (the review's example)", () => {
    const config = {
      triggers: [
        {
          trigger: "event.received",
          target: { entity_id: "event.hall_action" },
          options: { event_type: ["press_release"] },
          id: ID,
        },
      ],
      actions: [
        // HA itself names the branch of an if block "then"; this is real HA config.
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [{ condition: "trigger", id: ID }], then: [] },
        { action: "script.hall", data: { trig: "{{ trigger }}" } },
      ],
    };
    const change: FlowChange = {
      type: "set",
      path: ["triggers", 0, "options", "event_type"],
      value: ["hold"],
    };

    const after = applyEditorChange({ config, change });

    expect(JSON.stringify(after)).toContain(ID);
    expect(JSON.stringify(after)).not.toContain("Flur · hold");
  });
});
