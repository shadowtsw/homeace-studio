import { describe, expect, it } from "vitest";

import type { Flow } from "@/types/editor";

import { blockTypes, newBlock } from "../blockTypes";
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
  titles: { set_conversation_response: "Konversationsantwort festlegen" },
  labels: { set_conversation_response: "Antwort", no_response: "leer" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
};

const actionOf = (action: Record<string, unknown>) => {
  const flow: Flow = {
    entityId: "automation.x",
    kind: "automation",
    config: { actions: [action] },
    entityNames: {},
    isEditable: true,
  };

  return toDisplayFlow({ flow, catalog: null, texts }).actions[0];
};

describe("set_conversation_response", () => {
  it("shows the response, and edits it as a template", () => {
    const block = actionOf({ set_conversation_response: "Es sind {{ states('sensor.x') }} Grad" });

    expect(block?.isUnknown).toBe(false);
    expect(block?.title).toBe("Konversationsantwort festlegen");
    expect(block?.chips).toHaveLength(1);
    expect(block?.chips[0]).toMatchObject({
      text: "Es sind {{ states('sensor.x') }} Grad",
      edit: {
        path: ["actions", 0, "set_conversation_response"],
        title: "Antwort",
        editor: { type: "template" },
        isRemovable: false,
      },
    });
    // Its single value needs no name
    expect(block?.chips[0]?.label).toBeUndefined();
  });

  it("shows plain text, and that the response is cleared", () => {
    expect(actionOf({ set_conversation_response: "Erledigt" })?.chips[0]?.text).toBe("Erledigt");

    const [chip] = actionOf({ set_conversation_response: null })?.chips ?? [];
    // HA takes null: that is no missing value
    expect(chip?.isMissing).toBeUndefined();
    expect(chip?.text).toBe("leer");
    expect(chip?.edit).toMatchObject({ value: null, editor: { type: "template" } });
  });

  it("asks for the response of a new block", () => {
    const type = blockTypes({ section: "action", catalog: null, titles: texts.titles }).find(
      ({ key }) => key === "set_conversation_response",
    );
    const block = type && newBlock({ section: "action", type, catalog: null });

    // As HA's own editor starts
    expect(block).toEqual({ set_conversation_response: "" });
    expect(actionOf(block ?? {})?.chips[0]).toMatchObject({ text: "Antwort", isMissing: true });
  });

  it("keeps everything else a step can have", () => {
    const block = actionOf({ set_conversation_response: "x", alias: "Antwort", enabled: false });

    expect(block?.isDisabled).toBe(true);
    expect(block?.raw).toEqual({
      set_conversation_response: "x",
      alias: "Antwort",
      enabled: false,
    });
  });
});
