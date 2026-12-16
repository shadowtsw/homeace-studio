import { describe, expect, it } from "vitest";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { alignLines, type VersionLine } from "@/utils/versions/compareLines";

import { fileChanges, identityChanges, modeOf } from "../ownChanges";

function line(key: string, title: string, text: string, section = "action"): VersionLine {
  return { key, section, depth: 0, icon: "", title, text } as VersionLine;
}

describe("what saving changes against the file now (R36-1)", () => {
  it("names a changed value once with what both sides share: „Helligkeit 45 % → 30 %“", () => {
    const rows = alignLines({
      older: [line("a|0", "Licht einschalten", "Flur · Helligkeit 45 % · Übergang 2 s")],
      newer: [line("a|0", "Licht einschalten", "Flur · Helligkeit 30 % · Übergang 2 s")],
    });

    expect(fileChanges(rows)).toEqual([
      { kind: "changed", title: "Licht einschalten", from: "Flur · Helligkeit 45 %", to: "30 %" },
    ]);
  });

  it("keeps both texts whole when a part is only on one side", () => {
    const rows = alignLines({
      older: [line("a|0", "Licht einschalten", "Flur · Helligkeit 45 %")],
      newer: [line("a|0", "Licht einschalten", "Flur")],
    });

    expect(fileChanges(rows)).toEqual([
      { kind: "changed", title: "Licht einschalten", from: "Flur · Helligkeit 45 %", to: "Flur" },
    ]);
  });

  it("names the mode as words and lines only one side has; equal lines say nothing", () => {
    const rows = alignLines({
      older: [
        line("about|mode", "Modus", "Ignorieren", "about"),
        line("a|0", "Warten", "5 s"),
        line("a|1", "Benachrichtigen", "Handy"),
      ],
      newer: [
        line("about|mode", "Modus", "Parallel", "about"),
        line("a|0", "Warten", "5 s"),
        line("a|2", "Szene", "Abend"),
      ],
    });

    expect(fileChanges(rows)).toEqual([
      { kind: "changed", title: "Modus", from: "Ignorieren", to: "Parallel" },
      { kind: "removed", title: "Benachrichtigen", text: "Handy" },
      { kind: "added", title: "Szene", text: "Abend" },
    ]);
  });

  it("names the fields of the card „Identität“ that differ", () => {
    const now = { name: "Flur", description: "", author: "", sourceUrl: "" } as Recipe;

    expect(identityChanges(now, { ...now, name: "Flur neu", author: "Alex" })).toEqual([
      { kind: "identity", field: "name" },
      { kind: "identity", field: "author" },
    ]);
  });
});

describe("modeOf", () => {
  it("is the mode a flow names, else HA's default", () => {
    expect(modeOf({ mode: "queued" })).toBe("queued");
    expect(modeOf({})).toBe("single");
    expect(modeOf({ mode: 3 })).toBe("single");
  });
});
