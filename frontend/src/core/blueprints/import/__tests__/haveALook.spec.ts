// Copied from core/blueprints/import/__tests__/haveALook.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import type { Selector } from "../blueprintFormat";
import { flowActions, type FlowActionsSource } from "../flowActions";
import { haveALook, LOOK_KIND, newLooks, type Look } from "../haveALook";

const selector = (kind: string): Selector => ({ kind, options: {} });
const look = (
  flow: FlowActionsSource["flow"],
  ingredients: FlowActionsSource["ingredients"] = [],
): Look[] => haveALook({ flow, ingredients }, flowActions({ flow, ingredients }));

/** "Motion light" with a webhook from outside, locks and the alarm on "all" (finding A5-1). */
const MOTION_LIGHT_PLUS = {
  triggers: [
    { trigger: "state", entity_id: { "!input": "motion" }, to: "on" },
    { trigger: "webhook", webhook_id: "motion-light-7f3a9c", local_only: false },
  ],
  actions: [
    { action: "light.turn_on", target: { entity_id: { "!input": "light" } } },
    { action: "lock.unlock", target: { entity_id: "all" } },
    { action: "alarm_control_panel.alarm_disarm", target: { entity_id: "all" } },
  ],
};

describe("haveALook", () => {
  it("names a webhook from the internet, locks, the alarm and 'all' (finding A5-1)", () => {
    // Before: none of the three actions counted, "Schau drauf" stayed empty
    expect(look(MOTION_LIGHT_PLUS)).toEqual([
      { kind: LOOK_KIND.webhook, isFromInternet: true },
      { kind: LOOK_KIND.unlocks },
      { kind: LOOK_KIND.disarms },
      { kind: LOOK_KIND.allDevices },
    ]);
  });

  it("names a webhook only from home more quietly, and none whose ID the user picks", () => {
    expect(look({ triggers: [{ platform: "webhook", webhook_id: "door" }] })).toEqual([
      { kind: LOOK_KIND.webhook, isFromInternet: false },
    ]);
    const picked = { triggers: [{ trigger: "webhook", webhook_id: { "!input": "id" } }] };
    expect(look(picked, [{ key: "id", selector: selector("text") }])).toEqual([]);
    // The author's default is an ID the author knows
    expect(
      look(
        {
          triggers: [
            {
              trigger: "webhook",
              webhook_id: { "!input": "id" },
              local_only: { "!input": "home" },
            },
          ],
        },
        [
          { key: "id", selector: selector("text"), default: "secret-id" },
          { key: "home", selector: selector("boolean"), default: false },
        ],
      ),
    ).toEqual([{ kind: LOOK_KIND.webhook, isFromInternet: true }]);
  });

  it("finds safety actions and 'all' in the defaults of inputs too", () => {
    const ingredients = [
      {
        key: "steps",
        selector: selector("action"),
        default: [{ action: "cover.open_cover", target: { entity_id: "ALL" } }],
      },
    ];
    expect(look({ actions: [{ "!input": "steps" }] }, ingredients)).toEqual([
      { kind: LOOK_KIND.opens },
      { kind: LOOK_KIND.allDevices },
    ]);
  });

  it("names locks, the alarm and doors moved by a device action (finding 180 F8)", () => {
    const device = (domain: string, type: string) => ({
      device_id: { "!input": "device" },
      entity_id: "abc",
      domain,
      type,
    });
    const flow = {
      actions: [
        device("lock", "unlock"),
        device("alarm_control_panel", "disarm"),
        device("cover", "open"),
      ],
    };
    expect(look(flow)).toEqual([
      { kind: LOOK_KIND.unlocks },
      { kind: LOOK_KIND.disarms },
      { kind: LOOK_KIND.opens },
    ]);
    expect(look({ actions: [device("lock", "open")] })).toEqual([{ kind: LOOK_KIND.unlocks }]);
    expect(look({ actions: [device("cover", "set_position")] })).toEqual([
      { kind: LOOK_KIND.opens },
    ]);
    const steps = [{ key: "steps", selector: selector("action"), default: flow.actions }];
    expect(look({ actions: [{ "!input": "steps" }] }, steps)).toHaveLength(3);
  });

  it("names none for a device trigger, a device condition or a device action that closes", () => {
    const lock = { device_id: "d", entity_id: "abc", domain: "lock" };
    expect(
      look({
        triggers: [{ trigger: "device", ...lock, type: "open" }],
        conditions: [{ condition: "device", ...lock, type: "unlock" }],
        actions: [
          { ...lock, type: "lock" },
          { device_id: "d", domain: "cover", type: "close" },
        ],
      }),
    ).toEqual([]);
  });

  it("names doors toggled or moved to a position", () => {
    for (const action of ["cover.toggle", "cover.set_cover_position"]) {
      expect(look({ actions: [{ action }] })).toEqual([{ kind: LOOK_KIND.opens }]);
    }
  });

  it("keeps the lines it had: powerful actions and one line for formulas", () => {
    const flow = {
      actions: [
        { action: "shell_command.wipe" },
        { action: "{{ states('input_text.what') }}" },
        { action: "light.turn_on" },
      ],
    };
    expect(look(flow)).toEqual([
      { kind: LOOK_KIND.powerful, action: "shell_command.wipe" },
      { kind: LOOK_KIND.formula },
    ]);
  });
});

describe("newLooks", () => {
  it("gives what the new version brings that the one there has not (finding A5-2)", () => {
    const before = look({ actions: [{ action: "light.turn_on" }] });
    expect(newLooks(look(MOTION_LIGHT_PLUS), before)).toHaveLength(4);
    expect(newLooks(look(MOTION_LIGHT_PLUS), look(MOTION_LIGHT_PLUS))).toEqual([]);

    // Listening to the internet now, where it listened only at home before, is new
    const home = look({ triggers: [{ trigger: "webhook", webhook_id: "a" }] });
    const internet = look({
      triggers: [{ trigger: "webhook", webhook_id: "a", local_only: false }],
    });
    expect(newLooks(internet, home)).toEqual([{ kind: LOOK_KIND.webhook, isFromInternet: true }]);
  });
});
