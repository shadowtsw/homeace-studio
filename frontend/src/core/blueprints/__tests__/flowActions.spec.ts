// Copied from core/blueprints/__tests__/flowActions.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { flowActions, isPowerfulAction, MAX_FLOW_ACTIONS } from "../flowActions";

describe("flowActions", () => {
  it("lists every action once with its places, also in nested steps", () => {
    const flow = {
      triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
      actions: [
        { action: "light.turn_on", target: { entity_id: "light.a" } },
        {
          choose: [{ conditions: [], sequence: [{ action: "light.turn_on" }] }],
          // oxlint-disable-next-line unicorn/no-thenable
          default: [{ if: [], then: [{ service: "Shell_Command.wipe" }] }],
        },
        { parallel: [{ sequence: [{ action: "rest_command.call" }] }] },
      ],
    };
    expect(flowActions(flow)).toEqual({
      actions: [
        {
          action: "shell_command.wipe",
          source: "fixed",
          isPowerful: true,
          paths: ["actions.1.default.0.then.0"],
        },
        {
          action: "rest_command.call",
          source: "fixed",
          isPowerful: true,
          paths: ["actions.2.parallel.0.sequence.0"],
        },
        {
          action: "light.turn_on",
          source: "fixed",
          isPowerful: false,
          paths: ["actions.0", "actions.1.choose.0.sequence.0"],
        },
      ],
      hiddenCount: 0,
    });
  });

  it("marks a name from a template as powerful and one from an input as the user's choice", () => {
    const flow = {
      actions: [
        { action: "{{ 'hassio' ~ '.addon_stdin' }}" },
        { service_template: "light.turn_on" },
        { action: { "!input": "what_to_do" } },
      ],
    };
    expect(flowActions(flow).actions).toEqual([
      {
        action: "{{ 'hassio' ~ '.addon_stdin' }}",
        source: "template",
        isPowerful: true,
        paths: ["actions.0"],
      },
      { action: "light.turn_on", source: "template", isPowerful: true, paths: ["actions.1"] },
      { action: "what_to_do", source: "input", isPowerful: false, paths: ["actions.2"] },
    ]);
  });

  it("does not take data for an action as a step (a notification's buttons)", () => {
    const flow = {
      variables: { action: "hassio.addon_stdin" },
      actions: [
        {
          action: "notify.mobile_app_phone",
          data: { data: { actions: [{ action: "URI", title: "Open" }] } },
        },
        { event: "x", event_data: { action: "shell_command.y" } },
      ],
    };
    expect(flowActions(flow).actions.map((item) => item.action)).toEqual([
      "notify.mobile_app_phone",
    ]);
  });

  it("keeps the powerful ones when the list is cut, and says how many are left out", () => {
    const harmless = Array.from({ length: MAX_FLOW_ACTIONS + 5 }, (_, index) => ({
      action: `light.turn_on_${index}`,
    }));
    const result = flowActions({ actions: [...harmless, { action: "hassio.host_shutdown" }] });

    expect(result.actions).toHaveLength(MAX_FLOW_ACTIONS);
    expect(result.actions[0]?.action).toBe("hassio.host_shutdown");
    expect(result.hiddenCount).toBe(6);
  });

  it("knows the powerful domains and single actions, in any case", () => {
    expect(isPowerfulAction("homeassistant.restart")).toBe(true);
    expect(isPowerfulAction(" Recorder.Purge ")).toBe(true);
    expect(isPowerfulAction("camera.snapshot")).toBe(true);
    expect(isPowerfulAction("camera.turn_on")).toBe(false);
    expect(isPowerfulAction("light.turn_on")).toBe(false);
  });
});
