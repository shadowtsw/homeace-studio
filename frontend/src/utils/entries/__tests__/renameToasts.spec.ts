import { beforeEach, describe, expect, it } from "vitest";

import { i18n } from "@/i18n";
import type { EntityReference, RenameResult, SkipReason } from "@/services/renameService";

import { renameToasts } from "../renameToasts";

const NEW = "input_boolean.ferien";
const flow = (name: string, more: Partial<EntityReference> = {}): EntityReference => ({
  entityId: `automation.${name.toLowerCase()}`,
  name,
  kind: "automation",
  count: 1,
  isEditable: true,
  ...more,
});
const skipped = (name: string, reason: SkipReason, more: Partial<EntityReference> = {}) => ({
  ...flow(name, more),
  reason,
});
const texts = (result: Omit<RenameResult, "entityId">) =>
  renameToasts({ entityId: NEW, ...result }).map((toast) => toast.text);

beforeEach(() => {
  (i18n.global.locale as unknown as { value: string }).value = "de";
});

// Counter-review of Session 149, Fund 3: "Ein Eintrag nennt noch die alte ID" named nobody
describe("the toasts after „Entity-ID ändern“", () => {
  it("says the new ID and the places rewritten, and nothing more when all went well", () => {
    expect(
      renameToasts({ entityId: NEW, updated: [flow("Giessen", { count: 2 })], skipped: [] }),
    ).toEqual([{ text: `Entity-ID ist jetzt ${NEW}, 2 Verweise angepasst` }]);
    expect(texts({ updated: [], skipped: [] })).toEqual([`Entity-ID ist jetzt ${NEW}`]);
  });

  it("names the entry whose write Home Assistant refused, as an error", () => {
    const toasts = renameToasts({
      entityId: NEW,
      updated: [flow("Flur"), flow("Bad")],
      skipped: [skipped("Giessen", "failed")],
    });

    expect(toasts).toEqual([
      { text: `Entity-ID ist jetzt ${NEW}, 2 Verweise angepasst` },
      {
        text: "„Giessen“ nennt noch die alte ID: Home Assistant hat die Änderung dort abgelehnt. Bitte selbst anpassen.",
        tone: "error",
        // It names what the user has to find: it stays as long as a toast with a button
        isLong: true,
      },
    ]);
  });

  it("names up to three and counts the rest; unticked and not writable read the same", () => {
    const [, sentence] = texts({
      updated: [],
      skipped: [
        skipped("A", "manual", { isEditable: false }),
        skipped("B", "unticked"),
        skipped("C", "manual", { isEditable: false }),
        skipped("D", "unticked"),
        skipped("E", "unticked"),
      ],
    });

    expect(sentence).toBe(
      "„A“, „B“, „C“ und 2 weitere nennen noch die alte ID; bitte selbst anpassen",
    );
  });

  it("says each reason in its own sentence, the unexpected ones first", () => {
    const blueprint = { path: "homeace/movie_night.yaml", name: "Movie night", count: 1 };
    const sentences = texts({
      updated: [flow("Beides")],
      skipped: [
        skipped("Szene", "manual", { kind: "scene", isEditable: false }),
        skipped("Film", "blueprint", { isEditable: false, blueprint }),
        skipped("Beides", "blueprint", { isEditable: false, blueprint }),
        skipped("Keller", "unreachable"),
        skipped("Giessen", "failed"),
      ],
    });

    expect(sentences.slice(1)).toEqual([
      "„Giessen“ nennt noch die alte ID: Home Assistant hat die Änderung dort abgelehnt. Bitte selbst anpassen.",
      "„Keller“ nennt noch die alte ID: Home Assistant war nicht mehr erreichbar. Bitte selbst anpassen.",
      "„Film“, „Beides“ nennen noch die alte ID: Sie steht in der Blueprint „Movie night“. Bitte dort selbst anpassen.",
      "„Szene“ nennt noch die alte ID; bitte selbst anpassen",
    ]);
  });

  // Fund 4 of the counter-review of Session 154, (a) to (c)
  it("says two entries with the same name twice, so the sentence fits its names", () => {
    const [, sentence] = texts({
      updated: [],
      skipped: [
        skipped("Licht", "failed", { entityId: "automation.licht" }),
        skipped("Licht", "failed", { entityId: "automation.licht_2" }),
      ],
    });

    expect(sentence).toBe(
      "„Licht“, „Licht“ nennen noch die alte ID: Home Assistant hat die Änderung dort abgelehnt. Bitte selbst anpassen.",
    );
  });

  it("says several blueprints as several, each once", () => {
    const inFile = (name: string) => ({
      isEditable: false,
      blueprint: { path: `homeace/${name}.yaml`, name, count: 1 },
    });
    const [, sentence] = texts({
      updated: [],
      skipped: [
        skipped("Film", "blueprint", inFile("Movie night")),
        skipped("Kino", "blueprint", inFile("Movie night")),
        skipped("Flur", "blueprint", inFile("Motion light")),
      ],
    });

    expect(sentence).toBe(
      "„Film“, „Kino“, „Flur“ nennen noch die alte ID: Sie steht in den Blueprints „Movie night“, „Motion light“. Bitte dort selbst anpassen.",
    );
  });

  it("takes the form for several in Russian for 21 entries: the sentence shows no number", () => {
    (i18n.global.locale as unknown as { value: string }).value = "ru";
    const many = Array.from({ length: 21 }, (_, index) => skipped(`A${index}`, "unticked"));

    const [, several] = texts({ updated: [], skipped: many });
    const [, one] = texts({ updated: [], skipped: many.slice(0, 1) });

    expect(several).toMatch(/^В записях /);
    expect(one).toMatch(/^В записи /);
  });
});
