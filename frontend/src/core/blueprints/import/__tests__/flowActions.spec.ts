// Copied from core/blueprints/import/__tests__/flowActions.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import type { Selector } from "../blueprintFormat";
import {
  flowActions,
  isPowerfulAction,
  MAX_FLOW_ACTIONS,
  type FlowActionsSource,
} from "../flowActions";

const selector = (kind: string): Selector => ({ kind, options: {} });
const of = (flow: FlowActionsSource["flow"], ingredients: FlowActionsSource["ingredients"] = []) =>
  flowActions({ flow, ingredients });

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
    expect(of(flow)).toEqual({
      actions: [
        {
          action: "shell_command.wipe",
          source: "fixed",
          isPowerful: true,
          count: 1,
          paths: ["actions.1.default.0.then.0"],
          inputs: [],
        },
        {
          action: "rest_command.call",
          source: "fixed",
          isPowerful: true,
          count: 1,
          paths: ["actions.2.parallel.0.sequence.0"],
          inputs: [],
        },
        {
          action: "light.turn_on",
          source: "fixed",
          isPowerful: false,
          count: 2,
          paths: ["actions.0", "actions.1.choose.0.sequence.0"],
          inputs: [],
        },
      ],
      hiddenCount: 0,
    });
  });

  it("takes every name that is no plain action name as a template, so as powerful", () => {
    const flow = {
      actions: [
        { action: "{{ 'hassio' ~ '.addon_stdin' }}" },
        { action: "{# x #}hassio.addon_stdin" },
        { action: " light.turn_on" },
        { service_template: "light.turn_on" },
        { action: { "!input": "what_to_do" } },
      ],
    };
    expect(of(flow).actions).toEqual([
      {
        action: "{{ 'hassio' ~ '.addon_stdin' }}",
        source: "template",
        isPowerful: true,
        count: 4,
        paths: ["actions.0", "actions.1", "actions.2", "actions.3"],
        inputs: [],
      },
      {
        action: "what_to_do",
        source: "input",
        isPowerful: false,
        count: 1,
        paths: ["actions.4"],
        inputs: [],
      },
    ]);
  });

  it("reads the defaults of inputs: steps, and the name behind `action: !input`", () => {
    const flow = {
      actions: [{ action: { "!input": "svc" } }, { choose: [], default: { "!input": "extra" } }],
      sequence: { "!input": "own_steps" },
    };
    const ingredients = [
      { key: "svc", selector: selector("text"), default: "Shell_Command.wipe" },
      {
        key: "extra",
        selector: selector("action"),
        default: [{ action: "hassio.addon_stdin", data: { addon: "x" } }],
      },
      { key: "own_steps", selector: selector("action") },
      { key: "brightness", selector: selector("number"), default: 50 },
    ];
    expect(of(flow, ingredients).actions).toEqual([
      {
        action: "shell_command.wipe",
        source: "fixed",
        isPowerful: true,
        count: 1,
        paths: [],
        inputs: ["svc"],
      },
      {
        action: "hassio.addon_stdin",
        source: "fixed",
        isPowerful: true,
        count: 1,
        paths: [],
        inputs: ["extra"],
      },
      {
        action: "own_steps",
        source: "steps",
        isPowerful: false,
        count: 1,
        paths: ["sequence"],
        inputs: [],
      },
      {
        action: "svc",
        source: "input",
        isPowerful: false,
        count: 1,
        paths: ["actions.0"],
        inputs: [],
      },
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
    expect(of(flow).actions.map((item) => item.action)).toEqual(["notify.mobile_app_phone"]);
  });

  it("never lets templates or harmless ones push a written powerful name out of the list", () => {
    const templates = Array.from({ length: MAX_FLOW_ACTIONS + 5 }, (_, index) => ({
      action: `{{ 'light.turn_on_${index}' }}`,
    }));
    const harmless = Array.from({ length: MAX_FLOW_ACTIONS + 5 }, (_, index) => ({
      action: `light.turn_on_${index}`,
    }));
    const result = of({
      actions: [...templates, ...harmless, { action: "hassio.host_shutdown" }],
    });

    expect(result.actions).toHaveLength(MAX_FLOW_ACTIONS);
    expect(result.actions[0]?.action).toBe("hassio.host_shutdown");
    expect(result.actions[1]).toMatchObject({ source: "template", count: MAX_FLOW_ACTIONS + 5 });
    expect(result.actions[1]?.paths).toHaveLength(20);
    expect(result.hiddenCount).toBe(7);
  });

  it("knows the powerful domains and single actions, in any case", () => {
    expect(isPowerfulAction("homeassistant.restart")).toBe(true);
    expect(isPowerfulAction(" Recorder.Purge ")).toBe(true);
    expect(isPowerfulAction("camera.snapshot")).toBe(true);
    expect(isPowerfulAction("update.install")).toBe(true);
    expect(isPowerfulAction("mqtt.publish")).toBe(true);
    expect(isPowerfulAction("cloud.remote_connect")).toBe(true);
    expect(isPowerfulAction("camera.turn_on")).toBe(false);
    expect(isPowerfulAction("automation.turn_off")).toBe(false);
    expect(isPowerfulAction("light.turn_on")).toBe(false);
  });
});
