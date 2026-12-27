import type { BadRequestException } from "@nestjs/common";

import { requireNewFlowNamePlain } from "./flow-name";

const TAB = String.fromCharCode(9);
const OLD = { alias: `Flur${TAB}aus`, actions: [] };

/** What a refusal answers; null when nothing is refused. */
function answerOf(run: () => void): unknown {
  try {
    run();
    return null;
  } catch (error) {
    return (error as BadRequestException).getResponse();
  }
}

describe("requireNewFlowNamePlain (0.18.0, Gegenprüfung 265 F6)", () => {
  it("lets a plain name through, new or not", () => {
    expect(() =>
      requireNewFlowNamePlain({ config: { alias: "Flur an" }, before: [OLD] }),
    ).not.toThrow();
  });

  it("keeps a name with a tab that HA has, in its file or in what it runs", () => {
    expect(() => requireNewFlowNamePlain({ config: { ...OLD }, before: [OLD] })).not.toThrow();
    expect(() =>
      requireNewFlowNamePlain({ config: { ...OLD }, before: [{ alias: "x" }, OLD] }),
    ).not.toThrow();
  });

  it("refuses a new name with a tab or a line break", () => {
    for (const alias of [`Flur${TAB}an`, `Flur${String.fromCharCode(10)}an`]) {
      expect(
        answerOf(() => requireNewFlowNamePlain({ config: { alias }, before: [OLD] })),
      ).toMatchObject({ message: "ENTRY_NAME_CHARACTERS" });
    }
  });

  it("leaves no name and a name that is no text to HA", () => {
    expect(() => requireNewFlowNamePlain({ config: {}, before: [] })).not.toThrow();
    expect(() => requireNewFlowNamePlain({ config: { alias: 5 }, before: [] })).not.toThrow();
  });
});
