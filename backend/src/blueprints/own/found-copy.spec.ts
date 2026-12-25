import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { copyNameOf, isCopyNameOf, isHistoryOf } from "../repositories/own-history-files";
import {
  buildsAgain,
  foundCopies,
  isWrongCopyHistory,
  rebuiltHistory,
  type FileRow,
} from "./found-copy";
import { COPY_LANGUAGES, frozenRecipe, unfrozenTexts } from "./frozen-copy";
import { indexOfHistory, type OwnHistory, type OwnHistoryIndex } from "./own-history";
import { versionMarks } from "./own-version-marks";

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
  });
});
