import { describe, expect, it } from "vitest";

import type { ConfigPath, FlowChange } from "@/types/editor";

import { applyFlowChange } from "../flowChanges";
import {
  freeTriggerId,
  ownTriggerIdParts,
  readsTriggerId,
  staleTriggerIdPart,
  templatesOf,
} from "../ownTriggerIds";
import { applyEditorChange } from "../triggerIdFollow";

type Config = Record<string, unknown>;

const ENTITY = "event.dimmer_action";
const OWN = "haus/wohnzimmer/schalter/b8184 · press_release";
const HOLD = "haus/wohnzimmer/schalter/b8184 · hold";
const KIND_PATH: ConfigPath = ["triggers", 0, "options", "event_type"];

const trigger = (id: string | undefined, kinds: string[] = ["press_release"]) => ({
  trigger: "event.received",
  target: { entity_id: ENTITY },
  options: { event_type: kinds },
  ...(id === undefined ? {} : { id }),
});

/** HA's if block; HA itself names its branch "then", this is real HA config. */
const ifThen = (conditions: unknown, extra: Config = {}) => ({
  if: conditions,
  // oxlint-disable-next-line unicorn/no-thenable
  then: [],
  ...extra,
});

/** A Wenn / Dann as "Taste prüfen" makes it. */
const check = (id: unknown, button = "up") =>
  ifThen([
    { condition: "trigger", id },
    { condition: "state", entity_id: ENTITY, attribute: "button", state: button },
  ]);

const automation = (extra: Config = {}): Config => ({
  alias: "Dimmer (Kopie)",
  triggers: [trigger(OWN)],
  actions: [check(OWN, "up"), check(OWN, "down")],
  mode: "single",
  ...extra,
});

const setKinds = (kinds: unknown, path: ConfigPath = KIND_PATH): FlowChange => ({
  type: "set",
  path,
  value: kinds,
});

const idsOfChecks = (config: Config): unknown[] =>
  (config.actions as { if: { id: unknown }[] }[]).map((item) => item.if[0]?.id);

describe("applyEditorChange: the trigger ID HomeAce gave follows the kind (0.17.0, Fund 33)", () => {
  it("renames the ID and every check in the same step (the owner's copy: press_release → hold)", () => {
    const after = applyEditorChange({ config: automation(), change: setKinds(["hold"]) });

    expect(after.triggers).toEqual([trigger(HOLD, ["hold"])]);
    expect(idsOfChecks(after)).toEqual([HOLD, HOLD]);
    // Nothing else of the automation changes
    expect(after.alias).toBe("Dimmer (Kopie)");
    expect(after.mode).toBe("single");
  });

  it("follows into every place a condition can stand", () => {
    const asked = { condition: "trigger", id: OWN };
    const config = automation({
      conditions: [{ condition: "or", conditions: [asked, { not: [asked] }] }],
      actions: [
        { condition: "trigger", id: OWN, enabled: false },
        ifThen(asked, { else: [ifThen([{ and: [asked] }])] }),
        {
          choose: [{ conditions: [asked], sequence: [{ choose: { conditions: asked } }] }],
          default: [{ parallel: [{ sequence: [asked] }] }],
        },
        { repeat: { while: [asked], until: asked, sequence: [asked] } },
      ],
    });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(JSON.stringify(after)).not.toContain(OWN);
    // Every reference had its own place: as many as before, now with the new ID
    expect(JSON.stringify(after).split(HOLD).length).toBe(JSON.stringify(config).split(OWN).length);
    // A single condition stays a single one, a list a list
    expect((after.actions as Config[])[1]?.if).toEqual({ condition: "trigger", id: HOLD });
  });

  it("changes only the old ID in a list of IDs", () => {
    const config = automation({
      triggers: [trigger(OWN), { trigger: "time", at: "07:00", id: "morning" }],
      actions: [check([OWN, "morning"])],
    });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual([[HOLD, "morning"]]);
  });

  it("keeps an ID the user chose", () => {
    for (const id of ["Long press", "press_release", "Dimmer press_release", "· press_release"]) {
      const config = automation({ triggers: [trigger(id)], actions: [check(id)] });

      const after = applyEditorChange({ config, change: setKinds(["hold"]) });

      expect((after.triggers as Config[])[0]?.id).toBe(id);
      expect(idsOfChecks(after)).toEqual([id]);
    }
  });

  it("renames an ID the user typed in HomeAce's form too (review K5, the owner confirms)", () => {
    const id = "Küche · press_release";
    const config = automation({ triggers: [trigger(id)], actions: [check(id), check(id)] });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    // Nothing tells it from one HomeAce gave; every check follows, so the automation runs the same
    expect((after.triggers as Config[])[0]?.id).toBe("Küche · hold");
    expect(idsOfChecks(after)).toEqual(["Küche · hold", "Küche · hold"]);
  });

  it("takes the name as it stands, also when the device has another name by now", () => {
    const id = "Old name · with dot · press_release";
    const config = automation({ triggers: [trigger(id)], actions: [check(id)] });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual(["Old name · with dot · hold"]);
  });

  it("drops the old counter and takes a free ID", () => {
    const counted = `${OWN} 2`;
    const config = automation({ triggers: [trigger(counted)], actions: [check(counted)] });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual([HOLD]);
  });

  it("counts on when another trigger has the new ID already", () => {
    const config = automation({
      triggers: [trigger(OWN), trigger(HOLD, ["hold"])],
      actions: [check(OWN), check(HOLD)],
    });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect((after.triggers as Config[]).map((item) => item.id)).toEqual([`${HOLD} 2`, HOLD]);
    expect(idsOfChecks(after)).toEqual([`${HOLD} 2`, HOLD]);
  });

  it("never takes an ID a forgotten check still asks for", () => {
    const config = automation({ actions: [check(OWN), check(HOLD)] });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual([`${HOLD} 2`, HOLD]);
  });

  it("does nothing while the ID still names a kind of the trigger", () => {
    const config = automation();

    const after = applyEditorChange({ config, change: setKinds(["press_release", "hold"]) });

    expect(idsOfChecks(after)).toEqual([OWN, OWN]);
  });

  it("does nothing for several kinds afterwards, or none", () => {
    for (const kinds of [["hold", "long_press"], []]) {
      const after = applyEditorChange({ config: automation(), change: setKinds(kinds) });

      expect(idsOfChecks(after)).toEqual([OWN, OWN]);
    }
  });

  it("follows when a trigger of several kinds keeps one other kind", () => {
    const config = automation({ triggers: [trigger(OWN, ["press_release", "hold"])] });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual([HOLD, HOLD]);
  });

  it("does nothing for a kind given by a template", () => {
    const after = applyEditorChange({ config: automation(), change: setKinds(["{{ kind }}"]) });

    expect(idsOfChecks(after)).toEqual([OWN, OWN]);
  });

  it("does nothing when a template reads the trigger's ID or names the old one", () => {
    const templates = [
      "{{ trigger.id == 'x' }}",
      "{{ 'press_release' in trigger['id'] }}",
      "{{ trigger.get('id') }}",
      `{% if is_state('x', '${OWN}') %}on{% endif %}`,
    ];
    for (const template of templates) {
      const config = automation({ variables: { pressed: template } });

      const after = applyEditorChange({ config, change: setKinds(["hold"]) });

      expect(idsOfChecks(after)).toEqual([OWN, OWN]);
      expect((after.triggers as Config[])[0]?.id).toBe(OWN);
    }
  });

  it("still follows beside templates that do not read the ID", () => {
    const config = automation({
      variables: { index: "{{ trigger.idx }}", text: "trigger.id without braces" },
    });

    const after = applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(idsOfChecks(after)).toEqual([HOLD, HOLD]);
  });

  it("does nothing when another trigger shares the ID: its checks are its own as well", () => {
    const config = automation({ triggers: [trigger(OWN), trigger(OWN)] });

    const after = applyEditorChange({
      config,
      change: setKinds(["hold"], ["triggers", 1, "options", "event_type"]),
    });

    expect((after.triggers as Config[]).map((item) => item.id)).toEqual([OWN, OWN]);
    expect(idsOfChecks(after)).toEqual([OWN, OWN]);
  });

  it("goes back to the very same automation when the kind goes back", () => {
    const config = automation();

    const there = applyEditorChange({ config, change: setKinds(["hold"]) });
    const back = applyEditorChange({ config: there, change: setKinds(["press_release"]) });

    expect(back).toEqual(config);
  });

  it("leaves the ID alone when the user sets it, or the device without names to go by", () => {
    const config = automation();

    const named = applyEditorChange({
      config,
      change: { type: "set", path: ["triggers", 0, "id"], value: "Mine" },
    });
    const target = applyEditorChange({
      config,
      change: { type: "set", path: ["triggers", 0, "target", "entity_id"], value: "event.other" },
    });

    expect(idsOfChecks(named)).toEqual([OWN, OWN]);
    expect(idsOfChecks(target)).toEqual([OWN, OWN]);
  });

  it("follows a whole new trigger at the same place that keeps the ID", () => {
    const after = applyEditorChange({
      config: automation(),
      change: { type: "set", path: ["triggers", 0], value: trigger(OWN, ["hold"]) },
    });

    expect(idsOfChecks(after)).toEqual([HOLD, HOLD]);
  });

  it("keeps an ID the new trigger brings, and gives none to a trigger without one", () => {
    const own = applyEditorChange({
      config: automation(),
      change: { type: "set", path: ["triggers", 0], value: trigger("Mine", ["hold"]) },
    });
    const none = applyEditorChange({
      config: automation({ triggers: [trigger(undefined)] }),
      change: setKinds(["hold"]),
    });

    expect((own.triggers as Config[])[0]?.id).toBe("Mine");
    expect(idsOfChecks(own)).toEqual([OWN, OWN]);
    expect((none.triggers as Config[])[0]).not.toHaveProperty("id");
    expect(idsOfChecks(none)).toEqual([OWN, OWN]);
  });

  it("does nothing when the trigger becomes another kind of block", () => {
    const after = applyEditorChange({
      config: automation(),
      change: { type: "set", path: ["triggers", 0], value: { trigger: "state", id: OWN } },
    });

    expect(idsOfChecks(after)).toEqual([OWN, OWN]);
  });

  it("follows in HA's list of triggers inside the list and with the old key", () => {
    const nested = automation({ triggers: [{ triggers: [trigger("Other"), trigger(OWN)] }] });
    const old = { trigger: [trigger(OWN)], action: [check(OWN)] };

    const inList = applyEditorChange({
      config: nested,
      change: setKinds(["hold"], ["triggers", 0, "triggers", 1, "options", "event_type"]),
    });
    const withOldKey = applyEditorChange({
      config: old,
      change: setKinds(["hold"], ["trigger", 0, "options", "event_type"]),
    });

    expect(idsOfChecks(inList)).toEqual([HOLD, HOLD]);
    expect(JSON.stringify(withOldKey)).not.toContain(OWN);
  });

  it("does nothing in 'Warten auf' and in a script: their IDs are no 'Ausgelöst durch'", () => {
    const waiting = automation({
      actions: [{ wait_for_trigger: [trigger(OWN)] }, check(OWN)],
    });
    const script = { sequence: [{ wait_for_trigger: [trigger(OWN)] }] };
    const waitPath: ConfigPath = ["actions", 0, "wait_for_trigger", 0, "options", "event_type"];

    const after = applyEditorChange({ config: waiting, change: setKinds(["hold"], waitPath) });
    const inScript = applyEditorChange({
      config: script,
      change: setKinds(["hold"], ["sequence", 0, "wait_for_trigger", 0, "options", "event_type"]),
    });

    expect(JSON.stringify(after)).not.toContain(HOLD);
    expect(JSON.stringify(inScript)).not.toContain(HOLD);
  });

  it("applies every other change as before", () => {
    const changes: FlowChange[] = [
      { type: "insert", listPath: ["actions"], item: { delay: 5 } },
      { type: "remove", listPath: ["actions"], index: 0 },
      { type: "duplicate", listPath: ["triggers"], index: 0 },
      { type: "toggle", listPath: ["actions"], index: 1 },
      { type: "move", listPath: ["actions"], from: 1, to: 0 },
    ];
    for (const change of changes) {
      const config = automation();

      expect(applyEditorChange({ config, change })).toEqual(applyFlowChange({ config, change }));
    }
  });

  it("leaves the given config untouched", () => {
    const config = automation();
    const copy = structuredClone(config);

    applyEditorChange({ config, change: setKinds(["hold"]) });

    expect(config).toEqual(copy);
  });
});

describe("applyEditorChange: the name part follows the device (Fund 33, owner: „ja mitnehmen“)", () => {
  const KITCHEN = "event.kitchen_dimmer_action";
  const NAMES: Record<string, string> = {
    [ENTITY]: "haus/wohnzimmer/schalter/b8184",
    [KITCHEN]: "haus/kueche/schalter/c123",
    "event.unnamed": "",
  };
  const nameOf = (entityId: string) => NAMES[entityId] ?? null;
  // Both dimmers send the same value names
  const devices = { nameOf, keysOf: () => ["button"] };
  const TARGET_PATH: ConfigPath = ["triggers", 0, "target", "entity_id"];
  const setEntity = (value: unknown): FlowChange => ({ type: "set", path: TARGET_PATH, value });
  const KITCHEN_PRESS = "haus/kueche/schalter/c123 · press_release";
  const KITCHEN_HOLD = "haus/kueche/schalter/c123 · hold";

  it("renames the ID to the new device and every check with it (a copy for the second switch)", () => {
    const after = applyEditorChange({ config: automation(), change: setEntity(KITCHEN), devices });

    expect((after.triggers as Config[])[0]?.id).toBe(KITCHEN_PRESS);
    expect(idsOfChecks(after)).toEqual([KITCHEN_PRESS, KITCHEN_PRESS]);
  });

  it("takes a list of one entity, and a whole new target, the same way", () => {
    const list = applyEditorChange({ config: automation(), change: setEntity([KITCHEN]), devices });
    const target = applyEditorChange({
      config: automation(),
      change: { type: "set", path: ["triggers", 0, "target"], value: { entity_id: KITCHEN } },
      devices,
    });

    expect(idsOfChecks(list)).toEqual([KITCHEN_PRESS, KITCHEN_PRESS]);
    expect(idsOfChecks(target)).toEqual([KITCHEN_PRESS, KITCHEN_PRESS]);
  });

  it("keeps a name part that is not the old device's name (the user's, or renamed in HA)", () => {
    const id = "Flur · press_release";
    const config = automation({ triggers: [trigger(id)], actions: [check(id)] });

    const after = applyEditorChange({ config, change: setEntity(KITCHEN), devices });

    expect(idsOfChecks(after)).toEqual([id]);
  });

  it("keeps it for a device HA does not know, an empty name, several entities or none", () => {
    for (const value of ["event.gone", "event.unnamed", [KITCHEN, ENTITY], []]) {
      const after = applyEditorChange({ config: automation(), change: setEntity(value), devices });

      expect(idsOfChecks(after)).toEqual([OWN, OWN]);
    }
  });

  it("follows kind and device one after the other, in either order, and back", () => {
    const config = automation();
    const kindFirst = applyEditorChange({
      config: applyEditorChange({ config, change: setKinds(["hold"]), devices }),
      change: setEntity(KITCHEN),
      devices,
    });
    const deviceFirst = applyEditorChange({
      config: applyEditorChange({ config, change: setEntity(KITCHEN), devices }),
      change: setKinds(["hold"]),
      devices,
    });
    const back = applyEditorChange({
      config: applyEditorChange({ config: kindFirst, change: setEntity(ENTITY), devices }),
      change: setKinds(["press_release"]),
      devices,
    });

    expect(idsOfChecks(kindFirst)).toEqual([KITCHEN_HOLD, KITCHEN_HOLD]);
    expect(deviceFirst).toEqual(kindFirst);
    expect(back).toEqual(config);
  });

  it("follows both at once when the whole trigger changes", () => {
    const value = { ...trigger(OWN, ["hold"]), target: { entity_id: KITCHEN } };

    const after = applyEditorChange({
      config: automation(),
      change: { type: "set", path: ["triggers", 0], value },
      devices,
    });

    expect(idsOfChecks(after)).toEqual([KITCHEN_HOLD, KITCHEN_HOLD]);
  });

  it("follows the device on a trigger of several kinds, but not with a formula that reads the ID", () => {
    const several = automation({ triggers: [trigger(OWN, ["press_release", "hold"])] });
    const read = automation({ variables: { pressed: "{{ trigger.id }}" } });

    const severalAfter = applyEditorChange({
      config: several,
      change: setEntity(KITCHEN),
      devices,
    });
    const readAfter = applyEditorChange({ config: read, change: setEntity(KITCHEN), devices });

    expect(idsOfChecks(severalAfter)).toEqual([KITCHEN_PRESS, KITCHEN_PRESS]);
    expect(idsOfChecks(readAfter)).toEqual([OWN, OWN]);
  });
});

describe("ownTriggerIds: the form of the IDs HomeAce gives", () => {
  it("finds every formula, and those that read the trigger's ID or name it", () => {
    const templates = templatesOf({
      variables: { a: "{{ trigger.id }}", b: "plain text", c: ["{% if x %}y{% endif %}"] },
      actions: [{ if: "{{ 'Dimmer · press' in states('input_text.x') }}" }],
    });

    expect(templates).toHaveLength(3);
    expect(readsTriggerId({ templates: [templates[0] ?? ""], id: "x" })).toBe(true);
    expect(readsTriggerId({ templates: [templates[1] ?? ""], id: "Dimmer · hold" })).toBe(false);
    expect(readsTriggerId({ templates: [templates[2] ?? ""], id: "Dimmer · press" })).toBe(true);
  });

  it("tells what a misfitting ID still says: the kind, the other device, or both", () => {
    const base = { knownKinds: ["press", "hold"], name: "Bath", otherNames: ["Hall", "Bath"] };

    expect(staleTriggerIdPart({ ...base, id: "Bath · press", kinds: ["hold"] })).toBe("press");
    expect(staleTriggerIdPart({ ...base, id: "Hall · hold", kinds: ["hold"] })).toBe("Hall");
    expect(staleTriggerIdPart({ ...base, id: "Hall · press 2", kinds: ["hold"] })).toBe(
      "Hall · press",
    );
    expect(staleTriggerIdPart({ ...base, id: "Bath · hold", kinds: ["hold"] })).toBeNull();
    expect(staleTriggerIdPart({ ...base, id: "Flur · hold", kinds: ["hold"] })).toBeNull();
    expect(staleTriggerIdPart({ ...base, id: "Mine", kinds: ["hold"] })).toBeNull();
  });

  it("reads the name and the kind, with and without a counter", () => {
    expect(ownTriggerIdParts({ id: OWN, eventTypes: ["press_release"] })).toEqual({
      name: "haus/wohnzimmer/schalter/b8184",
      eventType: "press_release",
    });
    expect(ownTriggerIdParts({ id: "Dimmer · hold 12", eventTypes: ["hold"] })).toEqual({
      name: "Dimmer",
      eventType: "hold",
    });
  });

  it("takes a kind that ends in a number as it is", () => {
    expect(ownTriggerIdParts({ id: "Dimmer · button 2", eventTypes: ["button 2"] })).toEqual({
      name: "Dimmer",
      eventType: "button 2",
    });
  });

  it("knows no ID without a name, with a counter 1, or of another kind", () => {
    expect(ownTriggerIdParts({ id: " · hold", eventTypes: ["hold"] })).toBeNull();
    expect(ownTriggerIdParts({ id: "Dimmer · hold 1", eventTypes: ["hold"] })).toBeNull();
    expect(ownTriggerIdParts({ id: "Dimmer · hold", eventTypes: ["press"] })).toBeNull();
    expect(ownTriggerIdParts({ id: "Dimmer · hold", eventTypes: [""] })).toBeNull();
  });

  it("finds the first free ID", () => {
    expect(freeTriggerId({ base: "A · x", taken: new Set() })).toBe("A · x");
    expect(freeTriggerId({ base: "A · x", taken: new Set(["A · x", "A · x 2"]) })).toBe("A · x 3");
  });
});
