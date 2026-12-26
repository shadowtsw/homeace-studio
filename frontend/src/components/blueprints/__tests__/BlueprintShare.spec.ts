// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import { GATE_PROBLEM } from "@/core/blueprints/import/blueprintFormat";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { sharedText } from "@/core/blueprints/recipe/share";
import de from "@/locales/de";
import {
  checkBlueprintText,
  fetchBlueprint,
  type BlueprintListRow,
  type BlueprintView,
  type ImportPreview,
} from "@/services/blueprintsService";
import { useBlueprintShareStore } from "@/stores/blueprintShareStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useToastStore } from "@/stores/toastStore";
import { downloadText } from "@/utils/downloadText";

import BlueprintShare from "../BlueprintShare.vue";

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    checkBlueprintText: vi.fn<typeof checkBlueprintText>(),
    fetchBlueprint: vi.fn<typeof fetchBlueprint>(),
  };
});
vi.mock("@/utils/downloadText", () => ({ downloadText: vi.fn<typeof downloadText>() }));
// The flow view's step names: none needed here, and no network in tests
vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValue({ triggers: [], conditions: [], actions: [] }),
  };
});

/** The editor as a plain block: these tests are about the page, not about CodeMirror. */
const selectAll = vi.fn<() => void>();
const PlainEditor = defineComponent({
  props: {
    modelValue: { type: String, required: true },
    markedLines: { type: Array, default: () => [] },
  },
  setup(props, { expose }) {
    expose({ selectAll });
    return () =>
      h(
        "pre",
        { "data-editor": "", "data-marked": (props.markedLines as number[]).join(",") },
        props.modelValue,
      );
  },
});

/** The demo's "Door left open" (backend demo-blueprints.ts): a formula, a phone, a key in an address. */
const DOOR: Recipe = {
  ...emptyRecipe(),
  name: "Door left open",
  description: "Tells the phone when a door stays open while it is cold outside.",
  ingredients: [
    {
      key: "door",
      name: "Door",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: INGREDIENT_ROLE.required,
      section: null,
    },
  ],
  flow: {
    triggers: [{ trigger: "state", entity_id: { "!input": "door" }, to: "on" }],
    conditions: [
      {
        condition: "template",
        value_template: "{{ states('sensor.outside_temperature') | float(20) < 10 }}",
      },
    ],
    actions: [
      {
        action: "notify.mobile_app_demo_phone",
        data: {
          message: "The door is still open.",
          data: {
            url: "https://demo-home.duckdns.org/lovelace/doors?token=7c1e9a24f0b85d36e2a4c7f1b9d03e58",
          },
        },
      },
    ],
  },
};
const PLAIN: Recipe = {
  ...emptyRecipe(),
  name: "Evening light",
  author: "Anna",
  flow: { actions: [] },
};

const row = (path: string, name: string): BlueprintListRow =>
  ({
    domain: "automation",
    path,
    name,
    isOwn: true,
    users: [],
    error: null,
    sourceUrl: "",
    author: "",
    description: "",
  }) as unknown as BlueprintListRow;

async function open(recipe: Recipe, path = "homeace/door_left_open.yaml") {
  vi.mocked(fetchBlueprint).mockResolvedValue({
    summary: {} as never,
    checked: { isOk: true, recipe, text: {} as never, actions: {} as never, looks: [] },
  } as BlueprintView);
  const blueprints = useBlueprintsStore();
  blueprints.allRows = [row(path, recipe.name)];
  await blueprints.read({ domain: "automation", path });
  useBlueprintShareStore().start({ domain: "automation", path }, sharedText(recipe));
  const wrapper = mount(BlueprintShare, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { CodeEditor: PlainEditor },
    },
  });
  await flushPromises();
  return wrapper;
}

const accepted = { isOk: true } as ImportPreview;

describe("BlueprintShare (0.17, dummy version 85)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(checkBlueprintText).mockResolvedValue(accepted);
  });
  afterEach(() => vi.clearAllMocks());

  it("lists what belongs to the home, key first, and holds copying back with the reason", async () => {
    const wrapper = await open(DOOR);

    expect(
      wrapper.findAll("[data-share-bit]").map((bit) => bit.attributes("data-share-bit")),
    ).toEqual(["secret", "entity", "phone", "url"]);
    expect(wrapper.get("[data-share-copy]").attributes("disabled")).toBeDefined();
    expect(wrapper.get("[data-share-export]").attributes("disabled")).toBeDefined();
    expect(wrapper.get("[data-share-why]").text()).toBe(
      "Noch 4 Funde offen: erst entscheiden, dann teilen.",
    );
    // The open findings' lines are framed in the text
    expect(wrapper.get("[data-editor]").attributes("data-marked")).not.toBe("");
  });

  it("offers the way the recipe page has: ingredient, the step, or only letting it go", async () => {
    const wrapper = await open(DOOR);
    const jump = (kind: string) => wrapper.find(`[data-share-bit='${kind}'] [data-share-jump]`);

    // A formula and an action name: only the step (owner 11.12., question B)
    expect(jump("entity").text()).toBe("Zur Stelle");
    expect(jump("phone").text()).toBe("Zur Stelle");
    for (const kind of ["secret", "entity", "phone", "url"]) {
      expect(wrapper.find(`[data-share-bit='${kind}'] [data-share-keep]`).text()).toBe(
        "So mitgeben",
      );
    }

    await jump("phone").trigger("click");
    const share = useBlueprintShareStore();
    expect(share.open).toBeNull();
    expect(share.jump).toEqual({
      key: "automation:homeace/door_left_open.yaml",
      target: { kind: "step", blockId: "actions.0" },
    });
  });

  it("warns in the line when a key goes along on purpose, no window", async () => {
    const wrapper = await open(DOOR);

    await wrapper.get("[data-share-bit='secret'] [data-share-keep]").trigger("click");

    const warning = wrapper.get("[data-share-key-warning]");
    expect(warning.text()).toContain("Das sieht aus wie ein Schlüssel.");
    expect(wrapper.find("[role='dialog']").exists()).toBe(false);
    expect(wrapper.get("[data-share-bit='secret']").text()).toContain("Geht bewusst mit");
  });

  it("frees copying and exporting once every finding is decided; taking one back holds it again", async () => {
    const wrapper = await open(DOOR);
    for (const button of wrapper.findAll("[data-share-keep]")) await button.trigger("click");

    expect(wrapper.get("[data-share-why]").text()).toBe("");
    expect(wrapper.get("[data-share-export]").attributes("disabled")).toBeUndefined();
    expect(wrapper.get("[data-editor]").attributes("data-marked")).toBe("");

    await wrapper.get("[data-share-export]").trigger("click");
    expect(downloadText).toHaveBeenCalledWith({
      text: sharedText(DOOR),
      fileName: "door_left_open.yaml",
      type: "application/yaml",
    });
    expect(useToastStore().toasts.at(-1)?.text).toBe("„door_left_open.yaml“ wird gespeichert.");

    await wrapper.get("[data-share-bit='url'] [data-share-undo]").trigger("click");
    expect(wrapper.get("[data-share-export]").attributes("disabled")).toBeDefined();
  });

  it("says when nothing personal is there, and shows the four fields that go out", async () => {
    const wrapper = await open(PLAIN, "homeace/evening_light.yaml");

    expect(wrapper.find("[data-share-none]").text()).toContain("Nichts Persönliches gefunden.");
    expect(wrapper.get("[data-share-field='author']").text()).toBe("Anna");
    expect(wrapper.get("[data-share-field='sourceUrl']").text()).toBe("leer");
    expect(wrapper.get("[data-share-check]").text()).toContain(
      "Geht durch unsere Prüfung beim Holen",
    );
    expect(wrapper.get("[data-share-copy]").attributes("disabled")).toBeUndefined();
    expect(checkBlueprintText).toHaveBeenCalledWith(sharedText(PLAIN));
  });

  it("copies to the clipboard, or selects the text where the clipboard is closed (question 7)", async () => {
    const wrapper = await open(PLAIN, "homeace/evening_light.yaml");
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    await wrapper.get("[data-share-copy]").trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(sharedText(PLAIN));
    expect(wrapper.find("[data-share-clipboard-closed]").exists()).toBe(false);

    writeText.mockRejectedValue(new Error("closed"));
    await wrapper.get("[data-share-copy]").trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-share-clipboard-closed]").exists()).toBe(true);
    expect(selectAll).toHaveBeenCalled();
  });

  it("holds sharing back when our check refuses the text, and says why", async () => {
    vi.mocked(checkBlueprintText).mockResolvedValue({
      isOk: false,
      problems: [{ code: GATE_PROBLEM.tooLarge, path: "" }],
    } as ImportPreview);
    const wrapper = await open(PLAIN, "homeace/evening_light.yaml");

    expect(wrapper.find("[data-share-refused]").exists()).toBe(true);
    expect(wrapper.get("[data-share-why]").text()).toBe(
      "Teilen geht erst, wenn unsere Prüfung den Text annimmt.",
    );
    expect(wrapper.get("[data-share-copy]").attributes("disabled")).toBeDefined();
  });
});
