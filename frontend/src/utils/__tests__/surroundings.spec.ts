import { describe, expect, it } from "vitest";

import { readSurroundings } from "../surroundings";

const NOTHING = { place: null, isNoLoginUnsafe: false, container: null };
const inContainer = (container: unknown) =>
  readSurroundings({ place: "container", noLoginUnsafe: false, container });

describe("readSurroundings", () => {
  it.each([undefined, null, "app", { place: "moon", noLoginUnsafe: "yes" }])(
    "knows nothing from %j, so the UI behaves as in the app",
    (answer) => expect(readSurroundings(answer)).toEqual(NOTHING),
  );

  it("takes the place and the known facts, nothing else", () => {
    expect(inContainer({ haUrl: "https://ha.example.org", token: "x" })).toEqual({
      place: "container",
      isNoLoginUnsafe: false,
      container: { haUrl: "https://ha.example.org" },
    });
  });

  it.each(["javascript:alert(1)", "//evil.example", "/config", "", 7, null])(
    "builds no links on %j",
    (haUrl) => expect(inContainer({ haUrl }).container).toBeNull(),
  );

  it("knows a container's facts only in the container", () => {
    const answer = { place: "app", container: { haUrl: "https://ha.example.org" } };

    expect(readSurroundings(answer)).toEqual({ ...NOTHING, place: "app" });
  });
});
