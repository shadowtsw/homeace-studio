import { describe, expect, it } from "vitest";

import { readSurroundings } from "../surroundings";

const NOTHING = { place: null, isNoLoginUnsafe: false, container: null };
const FACTS = { haUrl: "https://ha.example.org", dataFolder: "/config", outdatedHa: null };
const inContainer = (container: unknown) =>
  readSurroundings({ place: "container", noLoginUnsafe: false, container });

describe("readSurroundings", () => {
  it.each([undefined, null, "app", { place: "moon", noLoginUnsafe: "yes" }])(
    "knows nothing from %j, so the UI behaves as in the app",
    (answer) => expect(readSurroundings(answer)).toEqual(NOTHING),
  );

  it("takes the place and the known facts, nothing else", () => {
    expect(inContainer({ ...FACTS, token: "x" })).toEqual({
      place: "container",
      isNoLoginUnsafe: false,
      container: FACTS,
    });
  });

  it.each(["javascript:alert(1)", "//evil.example", "/config", "", 7, null])(
    "builds no links on %j",
    (haUrl) => expect(inContainer({ ...FACTS, haUrl }).container).toBeNull(),
  );

  it("reads a HA that is too old only with both versions", () => {
    const outdatedHa = { version: "2025.7.4", minVersion: "2025.8.0" };

    expect(inContainer({ ...FACTS, outdatedHa }).container?.outdatedHa).toEqual(outdatedHa);
    expect(inContainer({ ...FACTS, outdatedHa: { version: 1 } }).container).toEqual(FACTS);
  });

  it("knows a container's facts only in the container", () => {
    const answer = { place: "app", container: FACTS };

    expect(readSurroundings(answer)).toEqual({ ...NOTHING, place: "app" });
  });
});
