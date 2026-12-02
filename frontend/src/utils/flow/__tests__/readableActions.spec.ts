import { describe, expect, it } from "vitest";

import type { DisplayBlock, Flow } from "@/types/editor";

import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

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
  titles: { service: "Aktion ausführen" },
  labels: { value_template: "Template" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

function actionOf(action: Record<string, unknown>): DisplayBlock | undefined {
  const flow: Flow = {
    entityId: "script.x",
    kind: "script",
    config: { sequence: [action] },
    entityNames: { "light.a": "Lampe" },
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts }).actions[0];
}

const shown = (block: DisplayBlock | undefined) =>
  block?.chips.map(({ label, text }) => (label ? `${label}: ${text}` : text));

describe("an action whose name is a template", () => {
  it("reads as HA's 'Perform action' with the template, its target and its data, only shown", () => {
    const action = {
      action: "{{ notify_service }}",
      target: { entity_id: "light.a" },
      data: { message: "Hallo", title: "{{ titel }}" },
    };
    const block = actionOf(action);

    expect(block?.isUnknown).toBe(false);
    expect(block?.readOnly).toBe("templateAction");
    expect(block?.title).toBe("Aktion ausführen");
    expect(shown(block)).toEqual([
      "Template: {{ notify_service }}",
      "Lampe",
      "message: Hallo",
      "title: {{ titel }}",
    ]);
    // Which action it is is known only when it runs: nothing to change, nothing to add
    expect(block?.chips.every((chip) => chip.edit === undefined)).toBe(true);
    expect(block?.addable).toEqual([]);
    expect(block?.defaults).toEqual([]);
    expect(block?.raw).toEqual(action);
  });

  it("reads the old spelling and a template with a dot in it the same way", () => {
    expect(actionOf({ service: "{{ dienst }}", data_template: { a: 1 } })?.readOnly).toBe(
      "templateAction",
    );
    expect(actionOf({ action: "{{ 'light.turn_' ~ an_aus }}" })?.title).toBe("Aktion ausführen");
  });

  it("leaves actions with a plain name as they were (template test)", () => {
    expect(actionOf({ action: "notify.notify" })?.readOnly).toBeUndefined();
  });
});

describe("lists and objects in the data of an action", () => {
  it("read as words: an object as 'key: value', a list as an enumeration, deeper ones shortened", () => {
    const block = actionOf({
      action: "script.turn_on",
      target: { entity_id: "light.a" },
      data: {
        variables: { name: "Mara", rooms: ["Küche", "Bad"], deep: [{ a: 1 }], ok: true },
        actions: [{ action: "CONFIRM", title: "Ja" }],
        options: ["a", 2.5],
        message: "{{ x }}",
        metadata: {},
      },
    });

    expect(shown(block)).toEqual([
      "Lampe",
      "variables: name: Mara, rooms: (Küche, Bad), deep: … (1), ok: ja",
      "actions: (action: CONFIRM, title: Ja)",
      "options: a, 2,5",
      // Templates stay templates
      "message: {{ x }}",
      "metadata: –",
    ]);
  });

  it("never print '[object Object]', also where an entity is expected", () => {
    // A blueprint input whose default is an object, put where HA wants an entity ID
    const inEntity = actionOf({
      condition: "state",
      entity_id: { entity_id: "light.a" },
      state: "on",
    });
    const legacy = actionOf({ service: "script.turn_on", entity_id: {} });

    expect(inEntity?.chips[0]?.text).toBe("(entity_id: light.a)");
    expect(legacy?.chips.map((chip) => chip.text)).toContain("–");
    for (const block of [inEntity, legacy]) {
      expect(block?.chips.some((chip) => chip.text.includes("[object Object]"))).toBe(false);
    }
  });

  it("are only shown, never edited as text", () => {
    const block = actionOf({ action: "script.turn_on", data: { variables: { a: 1 } } });

    expect(block?.chips[0]?.edit).toBeUndefined();
  });
});

describe("plain names", () => {
  it("leaves actions with a plain name as they were", () => {
    const plain = actionOf({ action: "notify.notify", data: { message: "Hallo" } });

    expect(plain?.readOnly).toBeUndefined();
    expect(plain?.title).toBe("notify.notify");
  });
});
