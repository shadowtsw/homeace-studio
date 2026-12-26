// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { createApp, defineComponent } from "vue";

import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import { blueprintTree } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { fetchFlow } from "@/services/editorService";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { Flow } from "@/types/editor";
import { ownChanges, type OwnChange } from "@/utils/blueprints/ownChanges";
import { namedFlow } from "@/utils/blueprints/recipeVersionLines";
import { plainCopy } from "@/utils/plainCopy";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
  };
});
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/** A plain automation; `mode` as given (none: HA's "single"). */
const terrace = (mode?: string): Flow => ({
  entityId: "automation.terrace",
  kind: "automation",
  isEditable: true,
  entityNames: { "binary_sensor.terrace_motion": "Terrace motion", "light.terrace": "Terrace" },
  config: {
    id: "1",
    alias: "Terrace light",
    ...(mode ? { mode } : {}),
    triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.terrace" } }],
  },
});

/** "Blueprint daraus machen", then saved: the draft's base is what the file has. */
async function saved(mode?: string) {
  const own = useOwnBlueprintStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(terrace(mode));
  await own.startFromEntry("automation.terrace");
  const draft = own.fresh;
  if (!draft) throw new Error("no draft");
  draft.base = structuredClone(JSON.parse(JSON.stringify(draft.recipe)));
  const setRow = (value: string) => own.changeFlow(draft, { type: "set", path: ["mode"], value });
  return { own, draft, setRow };
}

/** The save line's words, in German. */
function wordsOf(changes: OwnChange[]): string[] {
  let words: string[] = [];
  const app = createApp(
    defineComponent({
      setup() {
        const text = useOwnChangeText();
        words = changes.map(text);
        return () => null;
      },
    }),
  );
  app.use(createI18n({ legacy: false, locale: "de", messages: { de } }));
  app.mount(document.createElement("div"));
  app.unmount();
  return words;
}

describe("the mode row of an own blueprint (0.17.0 demo finding 2)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("writes the mode into the draft and the file, named in the save line", async () => {
    const { own, draft, setRow } = await saved();

    expect(setRow("restart")).toEqual([]);

    expect(draft.recipe.flow.mode).toBe("restart");
    expect(blueprintTree(plainCopy(draft.recipe)).mode).toBe("restart");
    expect(draft.ops).toEqual([]);
    expect(own.isDirty(draft)).toBe(true);
    expect(ownChanges(draft)).toEqual([{ kind: "mode", domain: "automation", to: "restart" }]);
    expect(wordsOf(ownChanges(draft))).toEqual(["Erneut ausgelöst: Neu starten"]);
  });

  it("is the saved draft again when the row goes back (no mode when the file had none)", async () => {
    const { own, draft, setRow } = await saved();

    setRow("queued");
    setRow("single");

    expect("mode" in draft.recipe.flow).toBe(false);
    expect(ownChanges(draft)).toEqual([]);
    expect(own.isDirty(draft)).toBe(false);
  });

  it("keeps the file's own mode when it goes back to it", async () => {
    const { own, draft, setRow } = await saved("parallel");

    setRow("single");
    expect(ownChanges(draft)).toEqual([{ kind: "mode", domain: "automation", to: "single" }]);

    setRow("parallel");
    expect(draft.recipe.flow.mode).toBe("parallel");
    expect(own.isDirty(draft)).toBe(false);
  });

  it("takes only HA's four modes", async () => {
    const { draft, setRow } = await saved("restart");

    setRow("whatever");

    expect(draft.recipe.flow.mode).toBe("restart");
    expect(ownChanges(draft)).toEqual([]);
  });

  it("leaves the mode in the flow the versions compare (line 'Modus')", async () => {
    const { draft, setRow } = await saved();

    setRow("queued");

    expect(namedFlow(plainCopy(draft.recipe)).mode).toBe("queued");
  });

  it("names a new order of the ingredients in the save line, and 'Verwerfen' brings it back (Fund 22)", async () => {
    const { own, draft } = await saved();
    const keys = () => draft.recipe.ingredients.map((item) => item.key);
    const before = keys();
    expect(before.length).toBeGreaterThan(1);

    own.moveTile(draft, { key: before[1]!, target: before[0]!, side: "before" });

    expect(keys()).toEqual([before[1], before[0], ...before.slice(2)]);
    expect(ownChanges(draft)).toEqual([{ kind: "order" }]);
    expect(wordsOf(ownChanges(draft))).toEqual(["Reihenfolge der Zutaten geändert"]);
    expect(own.isDirty(draft)).toBe(true);

    own.discard(draft);
    expect(keys()).toEqual(before);
    expect(ownChanges(draft)).toEqual([]);
  });
});
