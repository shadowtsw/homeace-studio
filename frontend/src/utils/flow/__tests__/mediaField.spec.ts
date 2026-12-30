import { describe, expect, it } from "vitest";

import { inputRef } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlockChip, ChipEdit, EditorCatalog, Flow } from "@/types/editor";
import { withMissingFields } from "@/utils/blueprints/missingFields";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { markedFlow, recipeDisplayFlow, unmarkedFlow } from "@/utils/blueprints/recipeFlow";

import { applyFlowChange } from "../flowChanges";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  labels: { media_content_id: "ID", media_content_type: "Type" },
  titles: {},
  choices: {},
  variants: { fixed: "Fixed", formula: "Formula" },
  behaviors: {},
  entity: "entity",
  locale: "en",
} as unknown as FlowTexts;

const field = (name: string, selector: Record<string, unknown>, required = false) => ({
  name,
  description: null,
  required,
  selector,
});
const action = (fields: Record<string, unknown>) => ({
  name: "Action",
  description: null,
  fields,
  target: null,
});

/** As HA 2026.12 describes them. */
const catalog = {
  triggers: {},
  conditions: {},
  actions: {
    "media_player.play_media": action({
      media: field("Media", { media: null }, true),
      announce: field("Announce", { boolean: {} }),
    }),
    "assist_satellite.announce": action({ media_id: field("Media ID", { media: {} }) }),
    "ai_task.generate_data": action({
      attachments: field("Attachments", { media: { accept: ["*"], multiple: true } }),
    }),
  },
} as unknown as EditorCatalog;

/** As HA 2025.8.0 describes it: two fields of their own. */
const olderCatalog = {
  triggers: {},
  conditions: {},
  actions: {
    "media_player.play_media": action({
      media_content_id: field("Content ID", { text: {} }, true),
      media_content_type: field("Content type", { text: {} }, true),
    }),
  },
} as unknown as EditorCatalog;

const PLAY = "media_player.play_media";
const URL = "https://example.com/gong.mp3";
const MEDIA_PATH = ["actions", 0, "data", "media"];

const configOf = (data: Record<string, unknown>, key = PLAY) => ({
  actions: [{ action: key, data }],
});

function chipsOf(config: Flow["config"], from = catalog): BlockChip[] {
  const flow: Flow = {
    entityId: "automation.a",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };
  return toDisplayFlow({ flow, catalog: from, texts }).actions[0]?.chips ?? [];
}

const nameOf = (chip: BlockChip): string => chip.label ?? chip.text;
const chipOf = (config: Flow["config"], name: string): BlockChip | undefined =>
  chipsOf(config).find((chip) => nameOf(chip) === name);

/** The config after a value in the field `name`, as the flow view writes it. */
function given(config: Flow["config"], name: string, value: unknown): Flow["config"] {
  const edit = chipOf(config, name)?.edit;
  if (!edit) throw new Error(`no field ${name}`);
  return applyFlowChange({ config, change: { type: "set", ...writeOf(edit, value) } });
}

function writeOf(edit: ChipEdit, value: unknown) {
  const write = edit.whole?.write ?? edit.wrap;
  return { path: edit.whole?.path ?? edit.path, value: write ? write(value) : value };
}

describe('what "Medien abspielen" plays (0.18, Fund 181)', () => {
  it("asks for the ID and the type, and writes the object HA takes", () => {
    const empty = configOf({});
    expect(chipsOf(empty)).toMatchObject([
      { text: "ID", isMissing: true, edit: { editor: { type: "text" } } },
      { text: "Type", isMissing: true, edit: { editor: { type: "values", isSingle: true } } },
    ]);

    const withId = given(empty, "ID", URL);
    expect(withId).toEqual(configOf({ media: { media_content_id: URL } }));
    expect(chipOf(withId, "Type")?.isMissing).toBe(true);
    expect(given(withId, "Type", "music")).toEqual(
      configOf({ media: { media_content_id: URL, media_content_type: "music" } }),
    );
    // The other way round as well
    expect(given(given(empty, "Type", "music"), "ID", URL)).toEqual(
      configOf({ media: { media_content_type: "music", media_content_id: URL } }),
    );
  });

  it("suggests the usual types and takes a formula in either field", () => {
    const formula = "{{ states('input_text.gong') }}";
    const config = configOf({
      media: { media_content_id: formula, media_content_type: "audio/mp3" },
    });

    expect(chipOf(config, "ID")?.edit).toMatchObject({
      editor: { type: "template" },
      variant: "formula",
      variants: [{ editor: { type: "text" } }, { editor: { type: "template" } }],
    });
    const type = chipOf(config, "Type");
    expect(type?.text).toBe("audio/mp3");
    expect(type?.edit?.editor).toMatchObject({ suggestions: expect.arrayContaining(["music"]) });
    expect(type?.edit?.variants?.map(({ editor }) => editor.type)).toEqual(["values", "template"]);
  });

  it("lets go of what HA noted about the old medium, and of nothing else", () => {
    const metadata = {
      title: "Gong",
      thumbnail: null,
      media_class: "music",
      children_media_class: null,
      navigateIds: [{}],
    };
    const media = { media_content_id: "old", media_content_type: "music", metadata };
    const config = configOf({ media, announce: true });

    expect(chipsOf(config).map(nameOf)).toEqual(["ID", "Type", "Announce"]);
    expect(given(config, "ID", URL)).toEqual(
      configOf({
        media: { ...media, media_content_id: URL, metadata: { navigateIds: [{}] } },
        announce: true,
      }),
    );

    const { navigateIds: _ids, ...onlyOld } = metadata;
    expect(given(configOf({ media: { ...media, metadata: onlyOld } }), "Type", "video")).toEqual(
      configOf({ media: { media_content_id: "old", media_content_type: "video" } }),
    );
  });

  it("shows a text saved for the whole of it, and makes an object of it with the next change", () => {
    const wrong = configOf({ media: URL });

    expect(chipsOf(wrong)).toMatchObject([
      { label: "ID", text: URL },
      { text: "Type", isMissing: true },
    ]);
    expect(given(wrong, "Type", "music")).toEqual(
      configOf({ media: { media_content_id: URL, media_content_type: "music" } }),
    );
    expect(given(wrong, "ID", "new")).toEqual(configOf({ media: { media_content_id: "new" } }));
  });

  it("asks for an empty part again", () => {
    const config = configOf({ media: { media_content_id: URL, media_content_type: "" } });
    expect(chipOf(config, "Type")?.isMissing).toBe(true);
  });

  it("keeps one formula for all of it, and offers no text in its place", () => {
    const chips = chipsOf(configOf({ media: "{{ medium }}" }));
    expect(chips).toHaveLength(1);
    expect(chips[0]?.edit).toMatchObject({ path: MEDIA_PATH, editor: { type: "template" } });
    expect(chips[0]?.edit?.variants).toBeUndefined();
  });

  it("leaves the older form as it is: HA refuses both together", () => {
    const config = configOf({ media_content_id: URL, media_content_type: "music" });

    for (const from of [catalog, olderCatalog]) {
      const chips = chipsOf(config, from);
      expect(chips.map((chip) => chip.edit?.path.join("."))).toEqual([
        "actions.0.data.media_content_id",
        "actions.0.data.media_content_type",
      ]);
      expect(chips.some((chip) => chip.isMissing)).toBe(false);
    }
    expect(chipsOf(configOf({}), olderCatalog).map(({ text }) => text)).toEqual([
      "Content ID",
      "Content type",
    ]);
  });

  it("leaves other actions with media alone, and never replaces a list", () => {
    const announce = chipsOf(configOf({ media_id: URL }, "assist_satellite.announce"));
    expect(announce).toMatchObject([{ label: "Media ID", text: URL }]);

    const attachments = [{ media_content_id: URL, media_content_type: "image/png" }];
    const list = chipsOf(configOf({ attachments }, "ai_task.generate_data"));
    expect(list).toHaveLength(1);
    expect(list[0]?.edit).toBeUndefined();
    expect(chipsOf(configOf({ media: attachments }))[0]?.edit).toBeUndefined();
  });
});

describe('"Medien abspielen" in an own blueprint', () => {
  const ingredient = (kind: string): Ingredient => ({
    key: "sound",
    name: "Sound",
    description: "",
    selector: { kind, options: {} },
    field: "text",
    role: "required",
    section: null,
  });
  const recipeOf = (media: unknown, ingredients: Ingredient[]): Recipe => ({
    formatVersion: 1,
    domain: "automation",
    name: "Gong",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    sections: [],
    ingredients,
    flow: { triggers: [], conditions: [], actions: [{ action: PLAY, data: { media } }] },
  });
  const shown = (recipe: Recipe, missingPaths: string[] = []) =>
    recipeDisplayFlow({ recipe, entityNames: {}, catalog, texts, missingPaths });

  it("keeps an ingredient for all of it as one place", () => {
    const recipe = recipeOf(inputRef("sound"), [ingredient("media")]);
    expect(shown(recipe).actions[0]?.chips).toMatchObject([{ text: "Sound", input: "sound" }]);
    expect(unmarkedFlow(markedFlow(recipe))).toEqual(recipe.flow);
  });

  it("changes the type beside an ingredient, which stays", () => {
    const media = {
      media_content_id: inputRef("sound"),
      media_content_type: "music",
      metadata: { title: "Gong" },
    };
    const recipe = recipeOf(media, [ingredient("text")]);
    const [id, type] = shown(recipe).actions[0]?.chips ?? [];

    expect(id).toMatchObject({ text: "Sound", input: "sound" });
    if (!type?.edit) throw new Error("no type");
    const change = { type: "set" as const, ...writeOf(type.edit, "video") };
    expect(unmarkedFlow(applyFlowChange({ config: markedFlow(recipe), change }))).toEqual(
      recipeOf({ media_content_id: inputRef("sound"), media_content_type: "video" }, []).flow,
    );
  });

  it("offers the ID as a setting, not a text HA refuses", () => {
    const places = (media: unknown) => fixedPlacesIn(shown(recipeOf(media, []))).map((p) => p.path);

    expect(places({ media_content_id: URL, media_content_type: "music" })).toEqual([
      "actions.0.data.media.media_content_id",
    ]);
    expect(places(URL)).toEqual([]);
  });

  it("asks with its two fields for a whole one made fixed without a value", () => {
    const recipe = recipeOf(null, []);
    const missing = [MEDIA_PATH.join(".")];
    const was = { sound: { ingredient: ingredient("media"), paths: missing } };
    const flow = withMissingFields(shown(recipe, missing), { missing, was, recipe });
    const chips = flow.actions[0]?.chips ?? [];

    expect(chips).toMatchObject([
      { text: "ID", isMissing: true, edit: { path: MEDIA_PATH, value: null } },
      { text: "Type", isMissing: true },
    ]);
    // Its tile leads back to the ingredient
    expect(fixedPlacesIn(flow).map(({ path }) => path)).toEqual(missing);
    // Either one fills the waiting place
    for (const chip of chips) {
      expect(chip.edit && writeOf(chip.edit, "x").path).toEqual(MEDIA_PATH);
    }
  });
});
