import { describe, expect, it } from "vitest";

import type { BlueprintListRow } from "@/services/blueprintsService";

import {
  BLUEPRINT_GROUP,
  canMakeBlueprintOf,
  foldCopies,
  groupOf,
  groupRows,
  hasOwnNamed,
  isFrozenCopy,
  isUnusable,
  sourceHost,
} from "../blueprintList";

const row = (over: Partial<BlueprintListRow>): BlueprintListRow => ({
  domain: "automation",
  path: "someone/x.yaml",
  name: "X",
  description: "",
  author: "",
  sourceUrl: "",
  inputCount: 1,
  isOwn: false,
  error: null,
  users: [],
  ...over,
});

describe("blueprint list", () => {
  it("finds an own blueprint of the same kind named like a text from outside", () => {
    const rows = [
      row({ path: "homeace/review_wecker.yaml", name: "Review Wecker", isOwn: true }),
      row({ path: "someone/flur.yaml", name: "Flur" }),
    ];
    expect(hasOwnNamed(rows, { domain: "automation", name: " review wecker " })).toBe(true);
    expect(hasOwnNamed(rows, { domain: "script", name: "Review Wecker" })).toBe(false);
    expect(hasOwnNamed(rows, { domain: "automation", name: "Flur" })).toBe(false);
  });

  it("sorts into broken, own, imported and HA's own", () => {
    expect(groupOf(row({ error: "no such file", isOwn: true }))).toBe(BLUEPRINT_GROUP.broken);
    expect(groupOf(row({ path: "homeace/a.yaml", isOwn: true }))).toBe(BLUEPRINT_GROUP.own);
    expect(groupOf(row({ path: "homeassistant/motion_light.yaml" }))).toBe(
      BLUEPRINT_GROUP.homeAssistant,
    );
    expect(groupOf(row({}))).toBe(BLUEPRINT_GROUP.imported);
  });

  it("puts a missing file with the broken ones, as not usable", () => {
    const missing = row({ name: "appliance_done", isMissing: true, users: ["automation.dryer"] });

    expect(groupOf(missing)).toBe(BLUEPRINT_GROUP.broken);
    expect(isUnusable(missing)).toBe(true);
    expect(isUnusable(row({ error: "?" }))).toBe(true);
    expect(isUnusable(row({}))).toBe(false);
  });

  it("groups in a fixed order, by name inside, empty groups left out", () => {
    const groups = groupRows({
      locale: "de",
      rows: [
        row({ name: "Zone", path: "homeassistant/z.yaml" }),
        row({ name: "Bewegung", path: "a/b.yaml" }),
        row({ name: "Ärger", path: "a/c.yaml" }),
        row({ name: "Kaputt", error: "?" }),
      ],
    });

    expect(groups.map((g) => [g.group, g.rows.map((r) => r.name)])).toEqual([
      ["broken", ["Kaputt"]],
      ["imported", ["Ärger", "Bewegung"]],
      ["homeAssistant", ["Zone"]],
    ]);
  });

  it("names the host of a source address, nothing for none or a broken one", () => {
    expect(sourceHost("https://community.home-assistant.io/t/x/1")).toBe(
      "community.home-assistant.io",
    );
    expect(sourceHost("")).toBe("");
    expect(sourceHost("not a url")).toBe("");
  });
});

describe("frozen copies of own blueprints", () => {
  const mark = (number: number, mainPath: string) => ({ number, latest: 3, mainPath, name: "Bad" });
  const main = row({
    path: "homeace/bad.yaml",
    isOwn: true,
    users: ["automation.oben"],
    version: mark(3, "homeace/bad.yaml"),
  });
  const copy = row({
    path: "homeace/bad_v1.yaml",
    isOwn: true,
    users: ["automation.unten", "automation.keller"],
    version: mark(1, "homeace/bad.yaml"),
  });

  it("tells a copy from its main file", () => {
    expect(isFrozenCopy(copy)).toBe(true);
    expect(isFrozenCopy(main)).toBe(false);
    expect(isFrozenCopy(row({}))).toBe(false);
  });

  it("folds a copy into its blueprint, with the version each user runs on", () => {
    const folded = foldCopies([main, copy, row({ name: "Other" })]);

    expect(folded).toHaveLength(2);
    expect(folded[0]?.users).toEqual(["automation.oben", "automation.unten", "automation.keller"]);
    expect(folded[0]?.older).toEqual([
      { entityId: "automation.unten", number: 1 },
      { entityId: "automation.keller", number: 1 },
    ]);
  });

  it("keeps another app's copy apart in `older` (Fund 118): nothing here moves it on", () => {
    const foreign = row({
      path: "homeace/bad_v6.yaml",
      isOwn: true,
      users: ["automation.preview"],
      version: { ...mark(6, "homeace/bad.yaml"), isForeign: true },
    });

    const folded = foldCopies([main, copy, foreign]);

    expect(folded).toHaveLength(1);
    expect(folded[0]?.older).toEqual([
      { entityId: "automation.unten", number: 1 },
      { entityId: "automation.keller", number: 1 },
      { entityId: "automation.preview", number: 6, isForeign: true },
    ]);
  });

  it("keeps the row of a copy whose main file is gone", () => {
    expect(foldCopies([copy])).toEqual([copy]);
  });
});

describe("canMakeBlueprintOf", () => {
  it("is for automations and scripts HA knows that are made from no blueprint", () => {
    expect(canMakeBlueprintOf({ domain: "automation", isInRegistry: true }, undefined)).toBe(true);
    expect(canMakeBlueprintOf({ domain: "script", isInRegistry: true }, null)).toBe(true);
  });

  it("is not for one made from a blueprint, one HA has no ID for, or another domain", () => {
    expect(canMakeBlueprintOf({ domain: "automation", isInRegistry: true }, { path: "a" })).toBe(
      false,
    );
    expect(canMakeBlueprintOf({ domain: "automation", isInRegistry: false }, undefined)).toBe(
      false,
    );
    expect(canMakeBlueprintOf({ domain: "scene", isInRegistry: true }, undefined)).toBe(false);
  });
});
