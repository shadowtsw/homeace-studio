import { describe, expect, it } from "vitest";

import { choiceText } from "../useFlowEntityDrop";

const t = (key: string, params: Record<string, unknown> = {}): string =>
  [key, ...Object.values(params)].join(" ");

describe("choiceText", () => {
  const text = (label: Parameters<typeof choiceText>[0]["label"]) =>
    choiceText({
      t: t as never,
      label,
      entityId: "sun.sun",
      stateText: ({ state, of }) => `‹${state} ${of?.entityIds.join()}›`,
    });

  it("says states in HA's words, and the rest as before", () => {
    expect(text({ key: "changesTo", state: "below_horizon" })).toBe(
      "flow.drop.choice.changesTo ‹below_horizon sun.sun›",
    );
    expect(text({ key: "aboveFor", params: { minutes: "5" } })).toBe("flow.drop.choice.aboveFor 5");
    expect(text({ key: "opens" })).toBe("flow.drop.choice.opens");
    expect(text({ text: "Einschalten" })).toBe("Einschalten");
  });
});
