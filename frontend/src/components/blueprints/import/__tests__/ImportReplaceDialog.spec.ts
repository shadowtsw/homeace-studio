// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { importBlueprint, planReplace, type ReplaceRow } from "@/services/blueprintImportService";
import {
  fetchRunning,
  type BlueprintListRow,
  type ImportPreview,
} from "@/services/blueprintsService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import ImportReplaceDialog from "../ImportReplaceDialog.vue";

vi.mock("@/services/blueprintImportService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintImportService")>();

  return {
    ...actual,
    planReplace: vi.fn<() => Promise<ReplaceRow[]>>(),
    importBlueprint: vi.fn<() => Promise<never>>(() => Promise.resolve({ path: "x" } as never)),
  };
});

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return { ...actual, fetchRunning: vi.fn<typeof fetchRunning>(() => Promise.resolve([])) };
});

const PATH = "s131/replace_me.yaml";
const preview: ImportPreview = {
  isOk: true,
  recipe: {
    name: "Replace me",
    domain: "automation",
    ingredients: [
      { key: "more", name: "Mehr" },
      { key: "then", name: "Danach" },
    ],
  } as unknown as Recipe,
  text: { name: "Replace me", description: "" } as never,
  actions: {} as never,
  looks: [],
  suggestedPath: "s131/replace_me_2.yaml",
  exists: true,
  existingPath: PATH,
  existingSourceUrl: "",
  existingLooks: [],
};
const ROWS: ReplaceRow[] = [
  { entityId: "automation.flur", missing: ["more"], refusal: null },
  {
    entityId: "automation.bad",
    missing: [],
    refusal: "Replace me: max: value must be at least 2",
    why: { kind: "runSetting", setting: "max", value: "1", name: "Replace me" },
  },
  { entityId: "automation.kueche", missing: [], refusal: null },
];

/** Own steps ask for the trigger ID "first", which the new text lacks. */
const LOST = [{ key: "then", ids: ["first"] }];
const LOST_TEXT =
  "„Danach“: die eigenen Schritte hier fragen nach „first“. In der neuen Fassung hat kein Auslöser diese ID, sie laufen nach dem Ersetzen nicht mehr.";

function setup(rows: ReplaceRow[] | Error) {
  vi.mocked(planReplace).mockImplementation(() =>
    rows instanceof Error ? Promise.reject(rows) : Promise.resolve(rows),
  );
  const store = useBlueprintImportStore();
  store.stage = "preview";
  store.preview = preview;
  useBlueprintsStore().allRows = [
    {
      domain: "automation",
      path: PATH,
      name: "Replace me",
      users: ROWS.map((row) => row.entityId),
    } as unknown as BlueprintListRow,
  ];
  useEntriesStore().entries = [
    { entityId: "automation.flur", name: "Flur" },
    { entityId: "automation.bad", name: "Bad" },
    { entityId: "automation.kueche", name: "Küche" },
  ] as unknown as Entry[];
  void store.planReplace();
  const wrapper = mount(ImportReplaceDialog, {
    props: { isBusy: false },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { store, wrapper };
}

const rowText = (entityId: string) =>
  document.querySelector(`[data-import-replace-row="${entityId}"]`)?.textContent ?? "";
const confirm = () => document.querySelector<HTMLButtonElement>(".confirm-dialog__danger");

describe("„Bisherige ersetzen …“ asks HA about each automation first (0.17.3, Fund 82)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    setActivePinia(createPinia());
    vi.mocked(importBlueprint).mockClear();
    vi.mocked(fetchRunning).mockReset().mockResolvedValue([]);
  });

  it("one row each from the start, then what replacing does to it; the button waits", async () => {
    setup(ROWS);
    expect(rowText("automation.flur")).toContain("Wird geprüft …");
    expect(confirm()?.disabled).toBe(true);

    await flushPromises();
    expect(planReplace).toHaveBeenCalledWith({ text: "", path: PATH });
    expect(rowText("automation.flur")).toContain(
      "Steht danach still, bis du dort „Mehr“ einträgst",
    );
    expect(rowText("automation.bad")).toContain(
      "Steht danach still: „Replace me“ ergibt als Höchstzahl der Durchläufe 1, Home Assistant verlangt eine ganze Zahl ab 2",
    );
    expect(rowText("automation.kueche")).toContain("Passt");
    expect(document.querySelector("[data-import-replace-goes-on]")?.className).not.toContain(
      "is-hidden",
    );
    expect(confirm()?.disabled).toBe(false);
  });

  it("replacing names those that stand still afterwards, nobody else", async () => {
    const { store } = setup(ROWS);
    await flushPromises();

    await store.save("replace");
    expect(importBlueprint).toHaveBeenCalledWith(
      expect.objectContaining({
        allowOverride: true,
        allowStill: ["automation.flur", "automation.bad"],
      }),
    );
  });

  it("names own steps that ask for a trigger ID the new text lacks: a hint, no lock", async () => {
    const rows = ROWS.map((row) =>
      row.entityId === "automation.bad" ? row : { ...row, lostAsks: LOST },
    );
    const { store } = setup(rows);
    await flushPromises();

    // Loads fine but its steps no longer run: the sentence stands where "Passt" stood
    expect(rowText("automation.kueche")).toContain(LOST_TEXT);
    expect(rowText("automation.kueche")).not.toContain("Passt");
    // Stands still and loses steps: both are said
    expect(rowText("automation.flur")).toContain(
      "Steht danach still, bis du dort „Mehr“ einträgst",
    );
    expect(rowText("automation.flur")).toContain(LOST_TEXT);
    expect(rowText("automation.bad")).not.toContain("fragen nach");
    expect(confirm()?.disabled).toBe(false);

    await store.save("replace");
    expect(importBlueprint).toHaveBeenCalledWith(
      expect.objectContaining({ allowStill: ["automation.flur", "automation.bad"] }),
    );
  });

  it("names own steps whose place the new text no longer has: not „Passt“, a hint, no lock", async () => {
    const hintOf = (entityId: string, tone: string) =>
      document.querySelector(
        `[data-import-replace-row="${entityId}"] [data-import-replace-hint="${tone}"]`,
      )?.textContent ?? "";
    const rows: ReplaceRow[] = [
      { ...ROWS[0]!, unused: [{ key: "old", name: "Alt", isPlace: false }] },
      ROWS[1]!,
      {
        ...ROWS[2]!,
        unused: [
          { key: "then_old", name: "Dann", isPlace: true },
          { key: "old", name: "Alt", isPlace: false },
        ],
      },
    ];
    const { store } = setup(rows);
    await flushPromises();

    // The place is gone (the name comes from the blueprint so far): loud, and "Passt" is not said
    expect(hintOf("automation.kueche", "warn")).toContain(
      "„Dann“: die eigenen Schritte hier gibt es in der neuen Fassung nicht mehr, sie laufen nach dem Ersetzen nicht mehr.",
    );
    expect(rowText("automation.kueche")).not.toContain("Passt");
    // A plain value without effect: said quietly, like before a version of an own blueprint
    expect(hintOf("automation.kueche", "muted")).toContain(
      "„Alt“: der eigene Wert hier hat in der neuen Fassung keine Wirkung mehr",
    );
    expect(rowText("automation.flur")).toContain("Steht danach still");
    expect(hintOf("automation.flur", "muted")).toContain("„Alt“: der eigene Wert hier");
    expect(rowText("automation.bad")).not.toContain("eigene");
    expect(confirm()?.disabled).toBe(false);

    await store.save("replace");
    expect(importBlueprint).toHaveBeenCalledWith(
      expect.objectContaining({ allowStill: ["automation.flur", "automation.bad"] }),
    );
  });

  // Fund 5 of the counter-review of Session 154: lost own steps were said quietly as a value
  // "without effect", and lost trigger IDs not at all
  it("says when HomeAce cannot read the blueprint so far, and a value that goes is a warning then", async () => {
    const rows: ReplaceRow[] = [
      { ...ROWS[2]!, isOldUnread: true, unused: [{ key: "then", name: "then", isPlace: false }] },
    ];
    setup(rows);
    await flushPromises();

    const hints = [
      ...document.querySelectorAll(
        `[data-import-replace-row="automation.kueche"] [data-import-replace-hint]`,
      ),
    ].map((hint) => [hint.getAttribute("data-import-replace-hint"), hint.textContent?.trim()]);
    expect(hints).toEqual([
      [
        "warn",
        "HomeAce kann die bisherige Datei nicht lesen: Ob eigene Schritte hier nach dem Ersetzen noch laufen, bitte selbst prüfen.",
      ],
      ["warn", "„then“: der eigene Wert hier hat in der neuen Fassung keine Wirkung mehr"],
    ]);
    expect(confirm()?.disabled).toBe(false);
  });

  it("HA silent: it says so; replacing asks HA again itself", async () => {
    setup(new Error("gone"));
    await flushPromises();

    expect(document.querySelector("[data-import-replace-error]")).not.toBeNull();
    expect(confirm()?.disabled).toBe(false);
  });

  // Question 8 of Session 150: replacing reloads the automation and ends a run; said before the click
  describe("an automation in a run right now says so before the click", () => {
    const runningRows = () =>
      [...document.querySelectorAll("[data-import-replace-running]")].map((hint) =>
        hint.closest("[data-import-replace-row]")?.getAttribute("data-import-replace-row"),
      );

    it("only the row of the one that runs carries the line, as the first one; nobody is locked", async () => {
      vi.mocked(fetchRunning).mockResolvedValue(["automation.flur"]);
      setup(ROWS);
      await flushPromises();

      expect(runningRows()).toEqual(["automation.flur"]);
      expect(rowText("automation.flur")).toContain(
        "Läuft gerade: Ersetzen bricht den Durchlauf ab",
      );
      const first = document.querySelector('[data-import-replace-row="automation.flur"] small');
      expect(first?.hasAttribute("data-import-replace-running")).toBe(true);
      expect(first?.className).toContain("is-warn");
      expect(rowText("automation.kueche")).not.toContain("Läuft gerade");
      expect(confirm()?.disabled).toBe(false);
    });

    it("nothing runs: no line", async () => {
      setup(ROWS);
      await flushPromises();

      expect(fetchRunning).toHaveBeenCalledWith(expect.arrayContaining(["automation.flur"]));
      expect(runningRows()).toEqual([]);
    });

    it("the question fails: no line, the button stays usable", async () => {
      vi.mocked(fetchRunning).mockRejectedValue(new Error("gone"));
      setup(ROWS);
      await flushPromises();

      expect(runningRows()).toEqual([]);
      expect(confirm()?.disabled).toBe(false);
    });
  });
});
