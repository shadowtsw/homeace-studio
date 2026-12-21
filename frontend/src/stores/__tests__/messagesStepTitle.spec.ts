import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "@/services/api";
import { useMessagesStore } from "@/stores/messagesStore";

const TEMPLATE = "Ein Schritt ist nicht ausgefüllt ({step}).";
const errorWith = (params: Record<string, string>) =>
  new ApiError("BLUEPRINT_FOREIGN_UNFINISHED", 422, { params });

describe("a step in a backend message (0.17.3, Fund 83)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useMessagesStore().catalog = { BLUEPRINT_FOREIGN_UNFINISHED: TEMPLATE };
  });

  const textOf = (params: Record<string, string>) =>
    useMessagesStore().textFor({ error: errorWith(params), fallback: "?" });

  it("says the block's title instead of the step's kind", () => {
    expect(textOf({ step: "numeric_state", section: "trigger" })).toBe(
      "Ein Schritt ist nicht ausgefüllt (Wert über oder unter Grenze).",
    );
    expect(textOf({ step: "template", section: "condition" })).toBe(
      "Ein Schritt ist nicht ausgefüllt (Template).",
    );
  });

  it("keeps a kind without a title, and a step without a section", () => {
    expect(textOf({ step: "light.turned_on", section: "trigger" })).toContain("(light.turned_on)");
    expect(textOf({ step: "numeric_state" })).toContain("(numeric_state)");
  });
});
