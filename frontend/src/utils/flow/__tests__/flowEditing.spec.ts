import { describe, expect, it } from "vitest";

import type { EditorCatalog, Flow } from "@/types/editor";

import { getAtPath, parsePath, setAtPath } from "../configPath";
import { durationKind, isSameDuration, joinDuration, splitDuration } from "../duration";
import { listValue, numberValue, timeValue, typedValue } from "../editValue";
import { stateSuggestions } from "../stateSuggestions";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";
import { classicFieldEditor, editorForSelector } from "../valueEditors";

const texts: FlowTexts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value) => `${value} %`,
  offset: { none: "keiner", before: (value) => `-${value}`, after: (value) => `+${value}` },
  behaviors: {},
  titles: {},
  labels: { to: "zu", for: "für", event: "Ereignis", offset: "Versatz" },
  choices: { sunset: "Sonnenuntergang", sunrise: "Sonnenaufgang" },
  variants: {},
  anyState: "beliebig",
  entity: "Entität",
};

const catalog: EditorCatalog = {
  triggers: {},
  conditions: {},
  actions: {
    "light.turn_on": {
      name: "Einschalten",
      description: null,
      target: { entity: [{ domain: ["light"] }] },
      fields: {
        brightness_pct: {
          name: "Helligkeit",
          description: null,
          required: false,
          selector: { number: { min: 0, max: 100, unit_of_measurement: "%" } },
        },
        transition: {
          name: "Übergang",
          description: null,
          required: false,
          selector: { number: { min: 0, max: 300 } },
        },
      },
    },
  },
};

function automation(config: Record<string, unknown>): Flow {
  return {
    entityId: "automation.x",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };
}

describe("config paths", () => {
  it("parses block ids into paths with list indexes", () => {
    expect(parsePath("actions.2.then.0")).toEqual(["actions", 2, "then", 0]);
  });

  it("changes one value and leaves everything else as it was", () => {
    const unknownPart = { keep: { deep: true } };
    const config = { alias: "A", actions: [{ delay: 5, extra: unknownPart }], x: 1 };

    const changed = setAtPath({
      root: config,
      path: ["actions", 0, "delay"],
      value: 10,
    }) as typeof config;

    expect(changed).toEqual({ alias: "A", actions: [{ delay: 10, extra: unknownPart }], x: 1 });
    expect(changed.actions[0]?.extra).toBe(unknownPart);
    expect(config.actions[0]?.delay).toBe(5);
    expect(Object.keys(changed)).toEqual(["alias", "actions", "x"]);
  });

  it("removes keys with undefined and creates missing objects", () => {
    expect(setAtPath({ root: { a: { b: 1, c: 2 } }, path: ["a", "b"], value: undefined })).toEqual({
      a: { c: 2 },
    });
    expect(
      setAtPath({ root: { actions: [{}] }, path: ["actions", 0, "data", "x"], value: 1 }),
    ).toEqual({
      actions: [{ data: { x: 1 } }],
    });
  });

  it("treats a single item where HA allows a list as index 0", () => {
    const config = { triggers: { trigger: "state", to: "on" } };

    expect(setAtPath({ root: config, path: ["triggers", 0, "to"], value: "off" })).toEqual({
      triggers: { trigger: "state", to: "off" },
    });
    expect(getAtPath({ root: config, path: ["triggers", 0, "to"] })).toBe("on");
  });
});

describe("value editors", () => {
  it("follows HA's selector", () => {
    expect(
      editorForSelector({
        selector: { number: { min: 0, max: 100, unit_of_measurement: "%" } },
        value: 5,
      }),
    ).toEqual({ type: "number", min: 0, max: 100, step: undefined, unit: "%" });
    expect(
      editorForSelector({
        selector: { entity: { filter: [{ domain: "light" }] } },
        value: "light.a",
      }),
    ).toEqual({
      type: "entity",
      domains: ["light"],
      isMultiple: false,
    });
    expect(
      editorForSelector({
        selector: { select: { options: ["a", { value: "b", label: "B" }] } },
        value: "c",
      }),
    ).toEqual({
      type: "choice",
      options: [
        { value: "a", label: "a" },
        { value: "b", label: "B" },
        { value: "c", label: "c" },
      ],
      isMultiple: false,
    });
  });

  it("edits templates as templates and leaves objects alone", () => {
    expect(editorForSelector({ selector: { number: {} }, value: "{{ states('x') }}" })).toEqual({
      type: "template",
    });
    expect(editorForSelector({ selector: { object: {} }, value: { a: 1 } })).toBeNull();
  });

  it("gives lists and objects no editor that could not show them", () => {
    const list = ["a", "b"];
    for (const type of ["text", "icon", "state", "template", "number", "time", "date", "boolean"]) {
      expect(editorForSelector({ selector: { [type]: {} }, value: list })).toBeNull();
      expect(editorForSelector({ selector: { [type]: {} }, value: { a: 1 } })).toBeNull();
    }
    expect(editorForSelector({ selector: { text: { multiple: true } }, value: list })).toBeNull();
    expect(editorForSelector({ selector: { select: {} }, value: { a: 1 } })).toBeNull();
    expect(editorForSelector({ selector: { entity: {} }, value: [{ id: "light.a" }] })).toBeNull();
    expect(classicFieldEditor({ field: "to", kind: "state", raw: { to: { a: 1 } } })).toBeNull();

    // A list where the field usually holds one value stays a list
    for (const type of ["entity", "area", "select"]) {
      expect(editorForSelector({ selector: { [type]: {} }, value: list })).toMatchObject({
        isMultiple: true,
      });
    }
  });

  it("edits a time or a date it cannot show as text", () => {
    const text = { type: "text", isMultiline: false };

    expect(editorForSelector({ selector: { time: {} }, value: "07:30:00" })).toEqual({
      type: "time",
    });
    expect(editorForSelector({ selector: { time: {} }, value: "input_datetime.x" })).toEqual(text);
    expect(editorForSelector({ selector: { date: {} }, value: "2026-12-24" })).toEqual({
      type: "date",
    });
    expect(editorForSelector({ selector: { date: {} }, value: "heute" })).toEqual(text);
  });

  it("knows the classic fields", () => {
    expect(
      classicFieldEditor({ field: "to", kind: "state", raw: { entity_id: "light.a" } }),
    ).toEqual({
      type: "values",
      stateOf: ["light.a"],
      hasAny: true,
    });
    expect(classicFieldEditor({ field: "event", kind: "sun", raw: {} })).toMatchObject({
      type: "choice",
    });
    // A count written as text stays text
    const countEditor = (count: unknown) =>
      classicFieldEditor({ field: "count", kind: "repeat", raw: { count } });
    expect(countEditor(3)).toEqual({ type: "number", min: 1 });
    expect(countEditor("3")).toEqual({ type: "text", isMultiline: false });
    expect(
      classicFieldEditor({ field: "at", kind: "time", raw: { at: "input_datetime.wecker" } }),
    ).toMatchObject({ type: "entity", domains: ["input_datetime", "sensor"] });
    expect(classicFieldEditor({ field: "at", kind: "time", raw: { at: "irgendwann" } })).toBeNull();
    expect(classicFieldEditor({ field: "for", kind: "state", raw: {} })).toEqual({
      type: "duration",
    });
  });
});

describe("edit info in the flow view", () => {
  it("gives chips the exact path of their value, also in the old syntax", () => {
    const flow = toDisplayFlow({
      flow: automation({
        trigger: [{ platform: "state", entity_id: "light.a", to: "on" }],
        action: [
          {
            service: "light.turn_on",
            target: { entity_id: "light.a" },
            data: { brightness_pct: 50 },
          },
        ],
      }),
      catalog,
      texts,
    });

    expect(flow.triggers[0]?.chips.map((chip) => chip.edit?.path)).toEqual([
      ["trigger", 0, "entity_id"],
      ["trigger", 0, "to"],
    ]);
    expect(flow.actions[0]?.chips.map((chip) => chip.edit?.path)).toEqual([
      ["action", 0, "target", "entity_id"],
      ["action", 0, "data", "brightness_pct"],
    ]);
    expect(flow.actions[0]?.chips[1]?.edit).toMatchObject({
      title: "Helligkeit",
      value: 50,
      isRemovable: true,
    });
  });

  it("keeps a list of entities a list, also where one entity is usual", () => {
    const flow = toDisplayFlow({
      flow: automation({
        conditions: [
          { condition: "zone", entity_id: ["person.a", "person.b"], zone: "zone.home" },
          { condition: "zone", entity_id: "person.a", zone: "zone.home" },
        ],
      }),
      catalog,
      texts,
    });
    const editors = flow.conditions.map((block) => block.chips[0]?.edit?.editor);

    expect(editors).toMatchObject([{ isMultiple: true }, { isMultiple: false }]);
  });

  it("offers unset optional fields to add", () => {
    const flow = toDisplayFlow({
      flow: automation({
        triggers: [{ trigger: "sun", event: "sunset" }],
        actions: [{ action: "light.turn_on", data_template: { brightness_pct: 50 } }],
      }),
      catalog,
      texts,
    });

    expect(flow.triggers[0]?.chips[0]).toMatchObject({ text: "Sonnenuntergang" });
    expect(flow.triggers[0]?.addable.map((field) => field.path)).toEqual([
      ["triggers", 0, "offset"],
    ]);
    expect(flow.actions[0]?.addable.map((field) => field.title)).toEqual(["Übergang"]);
    expect(flow.actions[0]?.addable[0]?.path).toEqual([
      "actions",
      0,
      "data_template",
      "transition",
    ]);
  });

  it("edits a template condition shorthand in place", () => {
    const flow = toDisplayFlow({
      flow: automation({ conditions: ["{{ is_state('a', 'on') }}"] }),
      catalog,
      texts,
    });

    expect(flow.conditions[0]?.chips[0]?.edit).toMatchObject({
      path: ["conditions", 0],
      editor: { type: "template" },
    });
  });

  it("reads the mode and defaults to single", () => {
    expect(toDisplayFlow({ flow: automation({ mode: "restart" }), catalog, texts }).mode).toBe(
      "restart",
    );
    expect(toDisplayFlow({ flow: automation({}), catalog, texts }).mode).toBe("single");
  });
});

describe("turning input into config values", () => {
  it("keeps one entity a string unless it was a list", () => {
    expect(listValue({ selected: ["light.a"], original: "light.b" })).toBe("light.a");
    expect(listValue({ selected: ["light.a"], original: ["light.b"] })).toEqual(["light.a"]);
    expect(listValue({ selected: ["light.a", "light.b"], original: "light.b" })).toEqual([
      "light.a",
      "light.b",
    ]);
    expect(listValue({ selected: [], original: "light.b" })).toBeUndefined();
  });

  it("keeps numbers and yes/no what they are, as HA tells them from text", () => {
    expect(typedValue({ input: "6", original: 5 })).toBe(6);
    expect(typedValue({ input: "-5,5", original: 5 })).toBe(-5.5);
    expect(typedValue({ input: "/5", original: 5 })).toBe("/5");
    expect(typedValue({ input: "007", original: 5 })).toBe("007");
    expect(typedValue({ input: "123456789012345678", original: 5 })).toBe("123456789012345678");
    expect(typedValue({ input: "false", original: true })).toBe(false);
    expect(typedValue({ input: "on", original: true })).toBe("on");
    expect(typedValue({ input: "6", original: "5" })).toBe("6");
    expect(typedValue({ input: "true", original: undefined })).toBe("true");
    expect(typedValue({ input: " ", original: 5 })).toBeUndefined();
    expect(listValue({ selected: ["1", "3"], original: [1, 2] })).toEqual([1, "3"]);
    // What was typed next to a number is a number, next to a text a text
    const typed = { selected: ["1", "3"], isTyped: true };
    expect(listValue({ ...typed, original: [1, 2] })).toEqual([1, 3]);
    expect(listValue({ ...typed, original: ["1"] })).toEqual(["1", "3"]);
    expect(listValue({ ...typed, original: undefined })).toEqual(["1", "3"]);
    expect(listValue({ selected: ["x"], isTyped: true, original: true })).toBe("x");
  });

  it("writes a duration in the form it had", () => {
    const parts = { hours: 1, minutes: 5, seconds: 30 };

    expect(joinDuration({ ...parts, original: "00:05:00" })).toBe("01:05:30");
    expect(joinDuration({ ...parts, original: "00:05" })).toBe("01:05:30");
    expect(joinDuration({ ...parts, original: "90" })).toBe("3930");
    expect(joinDuration({ ...parts, original: 90 })).toBe(3930);
    expect(joinDuration({ ...parts, original: { minutes: 5 } })).toEqual(parts);
    expect(joinDuration({ ...parts, original: undefined })).toEqual(parts);
    // What the text form cannot hold is written as HA's editor does
    const negative = { hours: 0, minutes: -30, seconds: 0 };
    expect(joinDuration({ ...negative, original: "00:05:00" })).toEqual(negative);
  });

  it("writes a negative duration and one with days as HA's editor does", () => {
    const parts = { hours: 1, minutes: 0, seconds: 30, isNegative: true };

    expect(joinDuration({ ...parts, original: "00:05:00" })).toBe("-01:00:30");
    expect(joinDuration({ ...parts, original: "90" })).toBe("-3630");
    expect(joinDuration({ ...parts, original: 90 })).toBe(-3630);
    expect(joinDuration(parts)).toStrictEqual({ hours: -1, minutes: 0, seconds: -30 });
    expect(joinDuration({ ...parts, days: 2, hasDays: true })).toStrictEqual({
      days: -2,
      hours: -1,
      minutes: 0,
      seconds: -30,
    });
    // Zero has no sign
    const zero = { hours: 0, minutes: 0, seconds: 0, isNegative: true };
    expect(joinDuration({ ...zero, original: "00:05:00" })).toBe("00:00:00");
    expect(joinDuration({ ...zero, original: 90 })).toBe(0);
    // Text, where HA's editor takes nothing else
    expect(joinDuration({ ...parts, isText: true })).toBe("-01:00:30");
    expect(joinDuration({ ...parts, isText: true, original: 90 })).toBe(-3630);
    // A day in a form without days
    const day = { days: 1, hours: 2, minutes: 0, seconds: 0, hasDays: true };
    expect(joinDuration({ ...day, original: "00:05:00" })).toBe("26:00:00");
  });

  it("writes milliseconds where there are some, or were before", () => {
    const parts = { hours: 0, minutes: 0, seconds: 1, milliseconds: 250 };

    expect(joinDuration(parts)).toStrictEqual(parts);
    expect(joinDuration({ ...parts, original: "00:00:01.5" })).toBe("00:00:01.25");
    expect(joinDuration({ ...parts, milliseconds: 5, original: "00:01" })).toBe("00:00:01.005");
    expect(joinDuration({ ...parts, original: 1.5 })).toBe(1.25);
    expect(joinDuration({ ...parts, original: "1.5" })).toBe("1.25");
    expect(joinDuration({ ...parts, isNegative: true })).toStrictEqual({
      hours: 0,
      minutes: 0,
      seconds: -1,
      milliseconds: -250,
    });

    const none = { ...parts, milliseconds: 0 };
    const whole = { hours: 0, minutes: 0, seconds: 1 };
    expect(joinDuration(none)).toStrictEqual(whole);
    expect(joinDuration({ ...none, original: { seconds: 1.5 } })).toStrictEqual(whole);
    expect(joinDuration({ ...none, original: { milliseconds: 400 } })).toStrictEqual({
      ...whole,
      milliseconds: 0,
    });
    expect(joinDuration({ ...none, original: "00:00:01.5" })).toBe("00:00:01");
  });

  it("knows how HA asks for a duration, and the same length in another spelling", () => {
    expect(durationKind({ enable_second: true })).toEqual({});
    expect(durationKind({ mode: "offset", enable_day: true })).toEqual({
      sign: "offset",
      hasDays: true,
    });
    expect(durationKind({ mode: "signed" })).toEqual({ sign: "signed" });
    expect(durationKind({ allow_negative: true })).toEqual({ sign: "signed" });
    expect(durationKind({ enable_millisecond: true })).toEqual({ hasMilliseconds: true });

    expect(isSameDuration("00:05", { minutes: 5 })).toBe(true);
    expect(isSameDuration(300, "00:05:00")).toBe(true);
    expect(isSameDuration("00:05", "00:06")).toBe(false);
    expect(isSameDuration("{{ x }}", "{{ x }}")).toBe(false);
  });

  it("reads numbers, times and durations", () => {
    expect(numberValue("21,5")).toBe(21.5);
    expect(numberValue("")).toBeUndefined();
    expect(timeValue("7:30")).toBe("7:30:00");
    const zero = {
      isNegative: false,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      milliseconds: 0,
    };
    expect(splitDuration({ value: { seconds: 1.5 } })).toEqual({
      ...zero,
      seconds: 1,
      milliseconds: 500,
    });
    expect(splitDuration({ value: "-00:00:01.25" })).toEqual({
      ...zero,
      isNegative: true,
      seconds: 1,
      milliseconds: 250,
    });
    expect(splitDuration({ value: 0.0005 })).toBeNull();
    expect(splitDuration({ value: "01:30:15" })).toEqual({
      ...zero,
      hours: 1,
      minutes: 30,
      seconds: 15,
    });
    expect(splitDuration({ value: 90 })).toEqual({ ...zero, minutes: 1, seconds: 30 });
    expect(splitDuration({ value: "{{ x }}" })).toBeNull();
    expect(splitDuration({ value: "00:05" })).toEqual({ ...zero, minutes: 5 });
    expect(splitDuration({ value: undefined })).toEqual(zero);
    expect(splitDuration({ value: "-00:30:00" })).toEqual({
      ...zero,
      isNegative: true,
      minutes: 30,
    });
    expect(splitDuration({ value: "26:00:00" })).toEqual({ ...zero, hours: 26 });
    expect(splitDuration({ value: "26:00:00", hasDays: true })).toEqual({
      ...zero,
      days: 1,
      hours: 2,
    });
    expect(joinDuration({ hours: 0, minutes: 5, seconds: 0 })).toEqual({
      hours: 0,
      minutes: 5,
      seconds: 0,
    });
  });

  it("never gives the duration editor a value it would change", () => {
    const forEditor = (value: unknown) =>
      classicFieldEditor({ field: "for", kind: "state", raw: { for: value } });
    const text = { type: "text", isMultiline: false };

    expect(forEditor("00:30:00")).toEqual({ type: "duration" });
    expect(forEditor("-00:30:00")).toEqual(text);
    expect(forEditor("00:00:00.0005")).toEqual(text);
    expect(forEditor({ milliseconds: 0.5 })).toBeNull();
    expect(forEditor({ minutes: -30 })).toBeNull();
    expect(forEditor({ minutes: "{{ x }}" })).toBeNull();
    expect(forEditor(undefined)).toEqual({ type: "duration" });
    expect(editorForSelector({ selector: { duration: {} }, value: "-00:30:00" })).toEqual(text);

    // An offset may be negative
    const offsetEditor = (offset: unknown) =>
      classicFieldEditor({ field: "offset", kind: "sun", raw: { offset } });
    const offset = { type: "duration", sign: "offset" };

    expect(offsetEditor("00:30:00")).toEqual(offset);
    expect(offsetEditor("-00:30:00")).toEqual(offset);
    expect(offsetEditor({ minutes: -30 })).toEqual(offset);
    expect(offsetEditor(undefined)).toEqual(offset);
    expect(offsetEditor("-00:00:01.5")).toEqual({ ...offset, hasMilliseconds: true });
    expect(offsetEditor("-00:00:00.0005")).toEqual(text);
    expect(offsetEditor({ milliseconds: -0.4 })).toBeNull();
    expect(offsetEditor({ minutes: "{{ x }}" })).toBeNull();
  });

  it("asks for an offset as HA does, with before and after", () => {
    const editor = (duration: Record<string, unknown>, value: unknown) =>
      editorForSelector({ selector: { duration }, value });

    expect(editor({ mode: "offset", enable_day: true }, "-00:30:00")).toEqual({
      type: "duration",
      sign: "offset",
      hasDays: true,
    });
    expect(editor({ allow_negative: true }, -5)).toEqual({ type: "duration", sign: "signed" });
    expect(editor({ enable_day: true }, "-00:30:00")).toEqual({ type: "text", isMultiline: false });
  });

  it("suggests states from options, the domain and the current state", () => {
    const extra = {
      unit: null,
      deviceClass: null,
      deviceId: null,
      deviceName: null,
      areaId: null,
      areaName: null,
      labels: [],
      categoryPath: null,
      isInRegistry: true,
    };
    const entities = [
      {
        ...extra,
        entityId: "input_select.modus",
        name: "Modus",
        shortName: "Modus",
        domain: "input_select",
        state: "Tag",
        options: ["Tag", "Nacht"],
      },
      {
        ...extra,
        entityId: "light.a",
        name: "A",
        shortName: "A",
        domain: "light",
        state: "on",
        options: null,
      },
    ];

    expect(stateSuggestions({ entityIds: ["input_select.modus"], entities })).toEqual([
      "Tag",
      "Nacht",
    ]);
    expect(stateSuggestions({ entityIds: ["light.a"], entities })).toEqual(["on", "off"]);
  });
});
