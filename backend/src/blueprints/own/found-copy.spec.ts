import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { copyNameOf, isCopyNameOf, isHistoryOf } from "../repositories/own-history-files";
import {
  buildsAgain,
  copiesBuiltIn,
  foundCopies,
  isWrongCopyHistory,
  rebuiltHistory,
  type FileRow,
} from "./found-copy";
import { COPY_LANGUAGES, frozenRecipe, unfrozenTexts } from "./frozen-copy";
import { indexOfHistory, type OwnHistory, type OwnHistoryIndex } from "./own-history";
import { foreignCopiesOf, versionMarks } from "./own-version-marks";

const DOMAIN = "automation" as const;
const MAIN = "homeace/xiaomi_bewegung.yaml";
const copyOf = (number: number) => `homeace/xiaomi_bewegung_v${number}.yaml`;
const RECIPE = {
  domain: DOMAIN,
  name: "XIAOMI - Bewegung",
  description: "Licht an bei Bewegung.",
} as Recipe;

/** A list row of a frozen copy as HomeAce writes it (`frozenRecipe`). */
function copyRow(number: number, language: (typeof COPY_LANGUAGES)[number] = "de"): FileRow {
  const { name, description } = frozenRecipe({ recipe: RECIPE, number, language });
  return { domain: DOMAIN, path: copyOf(number), name, description, isOwn: true };
}

const mainRow: FileRow = {
  domain: DOMAIN,
  path: MAIN,
  name: RECIPE.name,
  description: "",
  isOwn: true,
};

describe("frozen copies found without a history (Fund 118)", () => {
  describe("unfrozenTexts", () => {
    it("gives back the texts a copy was made from, in every language of the app", () => {
      for (const language of COPY_LANGUAGES) {
        const { name, description } = frozenRecipe({ recipe: RECIPE, number: 6, language });
        expect(unfrozenTexts({ name, description, number: 6 })).toEqual({
          name: RECIPE.name,
          description: RECIPE.description,
        });
      }
      const bare = frozenRecipe({
        recipe: { ...RECIPE, description: "" },
        number: 2,
        language: "ru",
      });
      expect(unfrozenTexts({ ...bare, number: 2 })).toEqual({ name: RECIPE.name, description: "" });
    });

    it("takes the whole name from the note when the copy's own name was cut", () => {
      const long = { ...RECIPE, name: "Sehr lang ".repeat(30).trim() };
      const { name, description } = frozenRecipe({ recipe: long, number: 12, language: "en" });

      expect(name.length).toBeLessThanOrEqual(200);
      expect(unfrozenTexts({ name, description, number: 12 })?.name).toBe(long.name);
    });

    it("refuses another number, a name or note changed by hand, and a name the user chose", () => {
      const { name, description } = frozenRecipe({ recipe: RECIPE, number: 6, language: "de" });

      expect(unfrozenTexts({ name, description, number: 7 })).toBeNull();
      expect(unfrozenTexts({ name: `${name} neu`, description, number: 6 })).toBeNull();
      expect(unfrozenTexts({ name, description: `x${description}`, number: 6 })).toBeNull();
      expect(
        unfrozenTexts({ name: "Bad v2", description: "Mein zweites Bad", number: 2 }),
      ).toBeNull();
      expect(
        unfrozenTexts({ name: "Bad (Version 2)", description: "Meine Fassung", number: 2 }),
      ).toBeNull();
    });
  });

  describe("copyNameOf", () => {
    it("names the main file and the number, like isCopyNameOf", () => {
      expect(copyNameOf("homeace/bad_v2.yaml")).toEqual({ main: "homeace/bad.yaml", number: 2 });
      expect(copyNameOf("homeace/bad_v6_2.yaml")).toEqual({ main: "homeace/bad.yaml", number: 6 });
      expect(copyNameOf("homeace/bad_v2_v3.yaml")).toEqual({
        main: "homeace/bad_v2.yaml",
        number: 3,
      });
      for (const path of ["homeace/bad.yaml", "homeace/bad_vx.yaml", "homeace/bad_v2.yml"]) {
        expect(copyNameOf(path)).toBeNull();
      }
      for (const path of ["homeace/bad_v2.yaml", "homeace/bad_v6_2.yaml", "homeace/a_v1_v2.yaml"]) {
        const name = copyNameOf(path);
        expect(name && isCopyNameOf({ main: name.main, path })).toBe(true);
      }
    });
  });

  describe("foundCopies", () => {
    it("finds a copy by its name, its marks and its main file in HA", () => {
      const rows = [mainRow, copyRow(6), copyRow(7, "ru"), copyRow(8, "fr")];

      expect(foundCopies(rows).map((copy) => [copy.path, copy.number, copy.mainPath])).toEqual([
        [copyOf(6), 6, MAIN],
        [copyOf(7), 7, MAIN],
        [copyOf(8), 8, MAIN],
      ]);
    });

    it("finds none without the main file, or for a blueprint the user named like a copy", () => {
      expect(foundCopies([copyRow(6)])).toEqual([]);
      expect(foundCopies([{ ...mainRow, isMissing: true }, copyRow(6)])).toEqual([]);
      const own: FileRow = {
        domain: DOMAIN,
        path: "homeace/bad_v2.yaml",
        name: "Bad v2",
        description: "",
        isOwn: true,
      };
      const bad: FileRow = { ...own, path: "homeace/bad.yaml", name: "Bad" };
      expect(foundCopies([bad, own])).toEqual([]);
      const foreign = { ...copyRow(6), isOwn: false, path: "imported/xiaomi_bewegung_v6.yaml" };
      expect(foundCopies([mainRow, foreign])).toEqual([]);
    });
  });

  describe("versionMarks with found copies", () => {
    const rows = [mainRow, copyRow(6), copyRow(7), copyRow(8)];
    const at = "2026-12-25T00:00:00.000Z";
    const history = (path: string, recipe: Recipe, more: Partial<OwnHistory> = {}): OwnHistory => ({
      domain: DOMAIN,
      path,
      versions: [{ number: 1, at, note: "", recipe }],
      ...more,
    });

    it("marks a main file without a history as the highest copy + 1, the copies under it", () => {
      const marks = versionMarks([], foundCopies(rows));

      expect(marks.get(MAIN)).toEqual({ number: 9, latest: 9, mainPath: MAIN, name: RECIPE.name });
      expect([6, 7, 8].map((number) => marks.get(copyOf(number))?.number)).toEqual([6, 7, 8]);
      expect(marks.get(copyOf(6))?.mainPath).toBe(MAIN);
    });

    it("leaves out histories wrongly begun for copies and one begun by itself (built again)", () => {
      const copy6 = frozenRecipe({ recipe: RECIPE, number: 6, language: "de" });
      const index: OwnHistoryIndex[] = [
        indexOfHistory(history(MAIN, RECIPE)),
        indexOfHistory(history(copyOf(6), copy6)),
      ];
      const marks = versionMarks(index, foundCopies(rows));

      expect(marks.get(MAIN)?.number).toBe(9);
      expect(marks.get(copyOf(6))).toMatchObject({ number: 6, mainPath: MAIN, latest: 9 });
    });

    it("keeps the numbers of a history with real saves; the copies fold under it", () => {
      const saved = history(MAIN, RECIPE, { fromEntityId: "automation.flur" });
      const marks = versionMarks([indexOfHistory(saved)], foundCopies(rows));

      expect(marks.get(MAIN)?.number).toBe(1);
      expect(marks.get(copyOf(8))).toMatchObject({ number: 8, latest: 1, mainPath: MAIN });
    });

    it("marks copies a history with real saves does not hold as another app's (finding 1)", () => {
      // Stable saved up to version 3 (copy 2 on record); the Preview froze 2 and 6 itself
      const recipe = RECIPE;
      const saved: OwnHistory = {
        domain: DOMAIN,
        path: MAIN,
        versions: [1, 2, 3].map((number) => ({
          number,
          at,
          note: "gespeichert",
          recipe,
          ...(number === 2 ? { copyPath: "homeace/xiaomi_bewegung_v2_2.yaml" } : {}),
        })),
      };
      const found = foundCopies([mainRow, copyRow(2), copyRow(3), copyRow(6)]);
      const marks = versionMarks([indexOfHistory(saved)], found);

      expect(marks.get("homeace/xiaomi_bewegung_v2_2.yaml")).toEqual({
        number: 2,
        latest: 3,
        mainPath: MAIN,
        name: RECIPE.name,
      });
      expect(marks.get(copyOf(2))).toMatchObject({ number: 2, latest: 3, isForeign: true });
      expect(marks.get(copyOf(6))).toMatchObject({ number: 6, latest: 3, isForeign: true });
      // A copy of the newest version is one HA wrote without an answer (Fund 85): the next save
      // takes it, it holds this app's version 3
      expect(marks.get(copyOf(3))).toEqual({
        number: 3,
        latest: 3,
        mainPath: MAIN,
        name: RECIPE.name,
      });
      expect(marks.get(MAIN)?.isForeign).toBeUndefined();
    });

    it("marks the second of two copies of one number as another app's, before and after the first look (finding 2)", () => {
      const second = { ...copyRow(6), path: "homeace/xiaomi_bewegung_v6_2.yaml" };
      const found = foundCopies([mainRow, copyRow(6), second, copyRow(7)]);
      const before = versionMarks([], found);
      const built = rebuiltHistory({
        domain: DOMAIN,
        path: MAIN,
        copies: [6, 7].map((number) => ({ number, copyPath: copyOf(number), recipe: RECIPE })),
        main: { number: 8, recipe: RECIPE },
        at,
        fileHash: null,
      });
      const after = versionMarks([indexOfHistory(built)], found);

      for (const marks of [before, after]) {
        expect(marks.get(MAIN)).toMatchObject({ number: 8, latest: 8 });
        expect(marks.get(copyOf(6))?.isForeign).toBeUndefined();
        expect(marks.get(copyOf(7))?.isForeign).toBeUndefined();
        expect(marks.get(second.path)).toMatchObject({ number: 6, latest: 8, isForeign: true });
      }
      expect(copiesBuiltIn(found).map((copy) => copy.path)).toEqual([copyOf(6), copyOf(7)]);
      expect(foreignCopiesOf(built, found)).toEqual([{ number: 6, path: second.path }]);
    });

    it("names the copies a history with real saves does not hold, not the one of its newest (finding 4)", () => {
      const saved: OwnHistory = {
        domain: DOMAIN,
        path: MAIN,
        versions: [1, 2, 3].map((number) => ({ number, at, note: "gespeichert", recipe: RECIPE })),
      };
      const found = foundCopies([mainRow, copyRow(7), copyRow(3), copyRow(2)]);

      expect(foreignCopiesOf(saved, found)).toEqual([
        { number: 2, path: copyOf(2) },
        { number: 7, path: copyOf(7) },
      ]);
      expect(foreignCopiesOf({ ...saved, path: "homeace/other.yaml" }, found)).toEqual([]);
    });
  });

  describe("buildsAgain", () => {
    const copies = foundCopies([mainRow, copyRow(6), copyRow(7)]);

    it("only a history begun by itself, and only for a copy newer than its one version", () => {
      expect(buildsAgain({ isUntouched: true, latest: 1, copies })).toBe(true);
      expect(buildsAgain({ isUntouched: false, latest: 1, copies })).toBe(false);
      expect(buildsAgain({ isUntouched: true, latest: 7, copies })).toBe(false);
      expect(buildsAgain({ isUntouched: true, latest: 1, copies: [] })).toBe(false);
    });
  });

  describe("isWrongCopyHistory and rebuiltHistory", () => {
    const at = "2026-12-25T00:00:00.000Z";
    const copy6 = frozenRecipe({ recipe: RECIPE, number: 6, language: "de" });
    const begun = (recipe: Recipe, more: Partial<OwnHistory> = {}): OwnHistory => ({
      domain: DOMAIN,
      path: copyOf(6),
      versions: [{ number: 1, at, note: "", recipe }],
      ...more,
    });

    it("knows a history begun for a copy only while nobody saved anything in it", () => {
      expect(isWrongCopyHistory(begun(copy6), 6)).toBe(true);
      expect(isWrongCopyHistory(begun(copy6), 7)).toBe(false);
      expect(isWrongCopyHistory(begun(RECIPE), 6)).toBe(false);
      const noted = begun(copy6);
      noted.versions[0].note = "Meine Notiz";
      expect(isWrongCopyHistory(noted, 6)).toBe(false);
      const withUser = begun(copy6);
      withUser.versions[0].user = { id: "u1", name: "Anna" };
      expect(isWrongCopyHistory(withUser, 6)).toBe(false);
      expect(isWrongCopyHistory(begun(copy6, { fromEntityId: "automation.a" }), 6)).toBe(false);
      expect(isWrongCopyHistory(begun(copy6, { isCreated: true }), 6)).toBe(false);
    });

    it("builds the versions from the copies and the main file, a fresh history the files accept", () => {
      const built = rebuiltHistory({
        domain: DOMAIN,
        path: MAIN,
        copies: [8, 6, 7].map((number) => ({ number, copyPath: copyOf(number), recipe: RECIPE })),
        main: { number: 9, recipe: RECIPE },
        at,
        fileHash: "abc",
      });

      expect(built.versions.map((item) => [item.number, item.copyPath])).toEqual([
        [6, copyOf(6)],
        [7, copyOf(7)],
        [8, copyOf(8)],
        [9, undefined],
      ]);
      expect(built).toMatchObject({ fileHash: "abc", isRebuilt: true });
      expect(isHistoryOf(JSON.parse(JSON.stringify(built)), { domain: DOMAIN, path: MAIN })).toBe(
        true,
      );
      expect(isHistoryOf({ ...built, isRebuilt: "yes" }, null)).toBe(false);
      expect(isHistoryOf({ ...built, isRebuilt: false }, null)).toBe(false);
      expect(isHistoryOf({ ...built, isCreated: 1 }, null)).toBe(false);
    });

    it("marks every built version's time as unknown, the files take only `true` (Fund 119)", () => {
      const built = rebuiltHistory({
        domain: DOMAIN,
        path: MAIN,
        copies: [6, 7].map((number) => ({ number, copyPath: copyOf(number), recipe: RECIPE })),
        main: { number: 8, recipe: RECIPE },
        at,
        fileHash: null,
      });

      expect(built.versions.map((item) => [item.number, item.at, item.isTimeUnknown])).toEqual([
        [6, at, true],
        [7, at, true],
        [8, at, true],
      ]);
      const read = JSON.parse(JSON.stringify(built)) as OwnHistory;
      expect(isHistoryOf(read, { domain: DOMAIN, path: MAIN })).toBe(true);
      expect(read.versions.every((item) => item.isTimeUnknown === true)).toBe(true);
      const withFlag = (isTimeUnknown: unknown) => ({
        ...built,
        versions: [{ ...built.versions[0], isTimeUnknown }, ...built.versions.slice(1)],
      });
      expect(isHistoryOf(withFlag(undefined), null)).toBe(true);
      for (const wrong of [false, "true", 1, null, {}]) {
        expect(isHistoryOf(withFlag(wrong), null)).toBe(false);
      }
    });
  });
});
