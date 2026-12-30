import { nextTick, onScopeDispose, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type FlowView from "@/components/flow/FlowView.vue";
import { useOwnAsks } from "@/composables/blueprints/useOwnAsks";
import { useTriggerIdTexts } from "@/composables/texts/useTriggerIdTexts";
import { onlyUsedIn } from "@/core/blueprints/recipe/ownEdit";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { THING_SELECTORS } from "@/core/blueprints/import/selectors";
import { isTemplate, valueAt } from "@/core/blueprints/import/tree";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import type { ChipEdit, FlowChange } from "@/types/editor";
import { defaultsAskingFor, lostIdOf } from "@/utils/blueprints/defaultAsks";
import { ownAskLines } from "@/utils/blueprints/ownAsks";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { ownPutBack, ownState } from "@/utils/blueprints/ownPutBack";
import { plainCopy } from "@/utils/plainCopy";
import { markedFlow } from "@/utils/blueprints/recipeFlow";
import * as placeId from "@/utils/blueprints/placeId";
import { removedPartOf } from "@/utils/flow/removedPart";

import type { TileWindow } from "./useTileWindow";

/** What RecipeView's flow view offers to the recipe around it. */
type FlowViewApi = Pick<InstanceType<typeof FlowView>, "openEditor" | "openMenu" | "close">;

export type RecipeFlowEditOptions = {
  /** The own blueprint being edited; none while only looking or filling in. */
  draft: () => OwnDraft | null | undefined;
  /** The flow's key ("Rückgängig", folded blocks). */
  flowId: () => string;
  recipe: () => Recipe;
  root: Ref<HTMLElement | null>;
  flowView: Ref<FlowViewApi | null>;
  byKey: ComputedRef<Map<string, Ingredient>>;
  marked: Ref<string | null>;
  markedFixed: Ref<string | null>;
  tileWindow: Ref<TileWindow | null>;
  windowFixed: ComputedRef<FixedPlace | null>;
  /** Opens the window at the tile of a place, once the card shows it. */
  openWindowAt: (id: string, options?: { isNameFocused?: boolean }) => void;
};

/** The id the flow view gives a block appended to this list. */
function newBlockId(recipe: Recipe, listPath: (string | number)[]): string {
  const list = valueAt(markedFlow(recipe), listPath.join("."));
  // A list is as long as it is; a single step (HA takes one instead of a list) counts one
  let length = list === undefined ? 0 : 1;
  if (Array.isArray(list)) length = list.length;
  return [...listPath, length].join(".");
}

/** Whether the marked fixed value still has its tile: gone with its step, or a formula by now (0.18). */
function isStillFixed(recipe: Recipe, path: string): boolean {
  const value = valueAt(recipe.flow, path);
  return value !== undefined && !isTemplate(value);
}

/** HA's selector for a new thing ingredient: what the step's field takes. */
function thingSelector(edit: ChipEdit) {
  const editor = edit.editor;
  if (editor.type === "area") return { kind: "area", options: {} };
  if (editor.type !== "entity") return { kind: "entity", options: {} };
  const isTarget = edit.path.at(-2) === "target";
  const filter = editor.domains.length > 0 ? { domain: editor.domains } : {};
  return isTarget
    ? { kind: "target", options: { entity: [filter] } }
    : {
        kind: "entity",
        options: { filter: [filter], ...(editor.isMultiple ? { multiple: true } : {}) },
      };
}

/**
 * The flow editor on an own blueprint in RecipeView (scene E2): a change of the flow keeps the
 * marks in step and names what left the recipe, a new step that needs a thing asks which
 * ingredient brings it, and "Wert ändern" of a fixed value opens the flow's own value editor.
 */
export function useRecipeFlowEdit({
  draft,
  flowId,
  recipe,
  root,
  flowView,
  byKey,
  marked,
  markedFixed,
  tileWindow,
  windowFixed,
  openWindowAt,
}: RecipeFlowEditOptions) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  const toasts = useToastStore();
  const flowUndo = useFlowUndoStore();
  // Who asks for which ID in own steps; asked by the flow beside it (`useRecipeFlow`)
  const { asks: ownAsks } = useOwnAsks(draft);
  const idWords = useTriggerIdTexts();
  const quotedList = (names: string[]): string =>
    names.map((name) => t("blueprints.own.quoted", { name })).join(", ");

  // "Rückgängig" ends with the draft, in its store (`ownBlueprintStore.endUndo`). Without a draft the
  // steps of a place go back through this page, so it ends with the page
  watch(flowId, (_id, before) => {
    if (!draft()) flowUndo.drop(before);
  });
  onScopeDispose(() => {
    if (!draft()) flowUndo.drop(flowId());
  });

  function onFlowChange(change: FlowChange): void {
    const current = draft();
    if (!current) return;
    const removed = removedPartOf(change);
    const before = removed ? ownState(current) : null;
    // A trigger only a default asks for: said before it goes (Session 109, gap 2)
    const asked = removed ? askedText(plainCopy(current.recipe), removed.path.join(".")) : "";
    const newBlock = change.type === "insert" ? newBlockId(current.recipe, change.listPath) : null;
    const dropped = own.changeFlow(current, change);
    if (marked.value && !byKey.value.has(marked.value)) marked.value = null;
    if (markedFixed.value && !isStillFixed(current.recipe, markedFixed.value)) {
      markedFixed.value = null;
    }
    const names = quotedList(dropped.map((item) => item.name));
    const droppedNote = names === "" ? "" : t("blueprints.own.droppedWithStep", { names });
    const note = [droppedNote, asked].filter(Boolean).join(" ") || undefined;
    // "Gelöscht" names what went along: "Rückgängig" in it brings both back
    if (note && !before) toasts.show({ text: note, tone: "info" });
    flowUndo.changed({
      flowId: flowId(),
      change,
      note,
      putBack: before
        ? ownPutBack({ draft: current, change, before, after: ownState(current) })
        : () => null,
    });
    // A new step that needs a thing asks right away which ingredient brings it (dummy version 72)
    if (newBlock) {
      void nextTick(() => {
        const block = root.value?.querySelector(`[data-block-id="${CSS.escape(newBlock)}"]`);
        block?.scrollIntoView({ block: "nearest" });
        block
          ?.querySelector<HTMLElement>(".flow-block-chip--entity.flow-block-chip--missing")
          ?.click();
      });
    }
  }

  /**
   * „Die Vorgabe von „Danach“ fragt nach seiner ID …“ (Session 109, gap 2), and the automations
   * whose own steps ask for it (Session 140), or "".
   */
  function askedText(recipe: Recipe, blockId: string): string {
    const places = defaultsAskingFor(recipe, blockId);
    const id = lostIdOf(recipe, blockId);
    return [
      places.length > 0
        ? t("blueprints.own.removeAsked", { names: quotedList(places) }, places.length)
        : "",
      ...(id !== null && ownAsks.value ? ownAskLines(ownAsks.value, id, idWords) : []),
    ]
      .filter(Boolean)
      .join(" ");
  }

  /** "Löschen" of a step names what leaves the recipe with it, and a default left asking for it. */
  function removeNote(block: { id: string }): string | null {
    const current = draft();
    if (!current) return null;
    const recipe = plainCopy(current.recipe);
    const gone = onlyUsedIn(recipe, block.id).map((item) => item.name);
    const notes = [
      gone.length > 0
        ? t("blueprints.own.removeNote", { names: quotedList(gone) }, gone.length)
        : "",
      askedText(recipe, block.id),
    ].filter(Boolean);
    return notes.length > 0 ? notes.join(" ") : null;
  }

  /** Things of the recipe a value editor of this kind can take. */
  function thingsFor(edit: ChipEdit): Ingredient[] {
    const kinds =
      edit.editor.type === "area" ? new Set(["area"]) : new Set(["entity", "target", "device"]);
    return recipe().ingredients.filter(
      (item) => THING_SELECTORS.has(item.selector.kind) && kinds.has(item.selector.kind),
    );
  }

  /** "Welche Zutat?": a thing of a step is an ingredient, never an entity of this home. */
  function askThing({ edit, anchor }: { edit: ChipEdit; anchor: HTMLElement }): boolean {
    const current = draft();
    if (!current || (edit.editor.type !== "entity" && edit.editor.type !== "area")) return false;
    const options = [
      ...thingsFor(edit).map((item) => ({
        value: placeId.ingredient(item.key),
        label: item.name,
        icon: "mdi-puzzle-outline",
      })),
      {
        value: "new",
        label: t("blueprints.own.newIngredient"),
        sub: t("blueprints.own.newIngredientSub"),
        isSubPlain: true,
        icon: "mdi-plus",
      },
    ];
    flowView.value?.openMenu({
      title: t("blueprints.own.whichIngredient", { what: edit.title }),
      options,
      anchor,
      onPick: (value) => {
        flowView.value?.close();
        const path = edit.path.join(".");
        if (placeId.isIngredient(value)) {
          own.useIngredientAt(current, { path, key: placeId.keyOf(value) });
          marked.value = placeId.keyOf(value);
        } else {
          const key = own.newIngredientAt(current, {
            path,
            name: edit.title || t("blueprints.own.thingName"),
            selector: thingSelector(edit),
          });
          marked.value = key;
          toasts.show({
            text: t("blueprints.own.newThing", { name: byKey.value.get(key)?.name ?? key }),
            tone: "info",
          });
          openWindowAt(placeId.ingredient(key), { isNameFocused: true });
        }
      },
    });
    return true;
  }

  /** "Wert ändern" of a fixed value: the flow's own value editor at its place. */
  function editFixedValue(): void {
    const fixed = windowFixed.value;
    if (!fixed) return;
    const chip = root.value?.querySelector<HTMLElement>(
      `[data-fixed="${CSS.escape(fixed.path)}"] .flow-block-chip`,
    );
    const anchor = chip ?? tileWindow.value?.anchor;
    tileWindow.value = null;
    if (anchor) flowView.value?.openEditor({ edit: fixed.edit, anchor });
  }

  return { onFlowChange, removeNote, askThing, editFixedValue };
}
