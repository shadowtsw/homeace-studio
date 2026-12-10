import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readHaYaml } from "./check/ha-yaml";
import { createMarkers, inputKeysOf } from "./blueprint-read";
import { MAX_MARKER_ROUNDS, markerRounds, mergeRounds } from "./marker-rounds";

const COVER = readFileSync(join(__dirname, "check", "__fixtures__", "cover-visible.yaml"), "utf8");

function metadata(): Record<string, unknown> {
  const read = readHaYaml(COVER);
  if (!read.isOk) throw new Error(JSON.stringify(read.problem));
  return (read.tree as { blueprint: Record<string, unknown> }).blueprint;
}

describe("markerRounds", () => {
  it("needs one round without visible", () => {
    const meta = { name: "x", domain: "automation", input: { a: { name: "A" } } };
    const markers = createMarkers(["a"]).input;
    expect(markerRounds({ metadata: meta, markers })).toEqual([{ input: markers, keys: [] }]);
  });

  it("shows hidden inputs in further rounds with the values they need, markers elsewhere", () => {
    const meta = metadata();
    const markers = createMarkers(inputKeysOf(meta.input)).input;

    const rounds = markerRounds({ metadata: meta, markers });

    expect(rounds).toHaveLength(3);
    expect(rounds[1].keys).toEqual([
      "morning_time",
      "morning_use_sun",
      "sun_sensor",
      "note_skipped",
    ]);
    expect(rounds[1].input).toEqual({
      ...markers,
      morning_enabled: true,
      mode: "summer",
      note_target: null,
    });
    // The offset needs "Follow the sun" on, which round two brings back as a marker
    expect(rounds[2]).toEqual({
      input: { ...markers, morning_enabled: true, morning_use_sun: true },
      keys: ["morning_sun_offset"],
    });
  });

  it("leaves what no value shows (visible: false, a condition that never holds) as a gap", () => {
    const meta = metadata();
    const markers = createMarkers(inputKeysOf(meta.input)).input;
    const keys = markerRounds({ metadata: meta, markers }).flatMap((round) => round.keys);
    expect(keys).not.toContain("never");
    // `winter_only` needs mode "winter", where the section of `mode` hides it
    expect(keys).not.toContain("winter_only");
    // `mode` shows only with a value of its own (its section asks for it): no marker can stand there
    expect(keys).not.toContain("mode");
  });

  it("puts inputs that need other values into other rounds, at most MAX_MARKER_ROUNDS", () => {
    const input: Record<string, unknown> = { choice: { name: "Choice", default: "a" } };
    for (let index = 0; index < MAX_MARKER_ROUNDS + 3; index += 1)
      input[`only_${index}`] = {
        name: "x",
        default: 0,
        visible: { field: "choice", value: `v${index}` },
      };
    const meta = { name: "x", domain: "automation", input };
    const markers = createMarkers(inputKeysOf(input)).input;

    const rounds = markerRounds({ metadata: meta, markers });

    expect(rounds).toHaveLength(MAX_MARKER_ROUNDS);
    expect(rounds.slice(1).map((round) => round.input.choice)).toEqual(
      Array.from({ length: MAX_MARKER_ROUNDS - 1 }, (_, index) => `v${index}`),
    );
  });
});

describe("mergeRounds", () => {
  it("takes a later round's place only for the inputs it brings back", () => {
    const bodies = [
      { a: { "!input": "a" }, b: 7, c: ["x"], d: true },
      { a: true, b: { "!input": "b" }, c: { "!input": "c" }, d: false },
    ];
    const rounds = [
      { input: {}, keys: [] },
      { input: {}, keys: ["b", "c"] },
    ];
    expect(mergeRounds({ bodies, rounds })).toEqual({
      a: { "!input": "a" },
      b: { "!input": "b" },
      c: { "!input": "c" },
      d: true,
    });
  });
});
