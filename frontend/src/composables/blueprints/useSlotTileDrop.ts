import type { Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import { DRAG_KIND, type Drag, type DropStatus } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useStateText } from "@/composables/texts/useStateText";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { slotSectionOf } from "@/utils/blueprints/fillCandidates";
import type { RecipePlace } from "@/utils/blueprints/recipeFlow";
import { hasLaneIn } from "@/utils/blueprints/slotLanes";
import { slotTileAnswer } from "@/utils/blueprints/slotTileDrop";
import { choiceText } from "@/utils/flow/entityChoices";

/** What a row of a list is dragged as: an entity, an entry, or a device. */
const ROW_KINDS: ReadonlySet<string> = new Set([
  DRAG_KIND.entity,
  DRAG_KIND.entry,
  DRAG_KIND.device,
]);

/** What the recipe page tells the tiles about the flow. */
export type TileDropPlaces = {
  /** The places of the ingredients in the flow; a tile without a lane there takes nothing. */
  places: Readonly<Ref<readonly RecipePlace[]>>;
};

/** The end of a place at its tile (`SlotTileChoices`): the choices open at `tile`, which flashes. */
export type TileAppend = (entityId: string, tile: HTMLElement) => void;

export type SlotTileDrop = {
  /** The tile of a place for own steps: it hands drops to its place, or says it has none. */
  isSlotTile: (key: string) => boolean;
  /** What letting go of `drag` on the tile does; null when the drag is not its business. */
  statusOf: (key: string, drag: Drag) => DropStatus | null;
  /** Let go on the tile: the place opens its choices at the tile; the list stays as it was. */
  drop: (key: string, drag: Drag, tile: HTMLElement) => void;
  /** The tile of a place hands its drops to its end; the answer forgets it again. */
  registerEnd: (key: string, append: TileAppend) => () => void;
};

/**
 * The tile of a place for own steps as a drop area (0.17.0, Fund 26), while filling in (A3) and in
 * the values of a finished entry (A4). It has no rules of its own: what it takes, why not and the
 * choices are those of its place (`slotTileAnswer`), and letting go is a click on the row of the
 * place's list (Fund 21): the place puts it at the end of its steps through its own menu. The page
 * stays where it is (Fund 36): the menu opens at the tile, the step goes into the place's value
 * whether its lane is shown or not, and the tile flashes with its new count.
 */
export function useSlotTileDrop({ places }: TileDropPlaces): SlotTileDrop {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();
  const plainDrag = usePlainEntityDrag();
  const eventValues = useEventValuesStore();
  const stateText = useStateText();
  const { catalog } = useFlowDisplayOptions();

  function placeOf(key: string) {
    const ingredient = fillStore.session?.recipe.ingredients.find((item) => item.key === key);
    const section = ingredient ? slotSectionOf(ingredient) : null;
    if (!ingredient || ingredient.field !== FIELD_KIND.slot || !section) return null;
    return { name: ingredient.name, section, hasLane: hasLaneIn(places.value, key) };
  }

  const isSlotTile = (key: string): boolean => placeOf(key) !== null;

  function statusOf(key: string, drag: Drag): DropStatus | null {
    const place = placeOf(key);
    if (!place) return null;
    const refusal = (text: string): DropStatus => ({ text, isOk: false, isSingle: true });
    // A block stays in its flow; a device only goes onto a tile that asks for one (as every tile)
    if (drag.kind === DRAG_KIND.block) return refusal(t("drag.why.blockOnlyFlow"));
    if (!ROW_KINDS.has(drag.kind)) return null;
    // Not used in the flow, or only in a formula: the same words as its list (Fund 26, questions 1, 2)
    if (!place.hasLane) return refusal(t("blueprints.fill.list.unused", place));
    if (drag.kind === DRAG_KIND.device) return refusal(t("drag.why.tileMisfit", place));
    const entity = plainDrag.dragged.value;
    if (!entity) return null;

    const answer = slotTileAnswer({
      entity,
      section: place.section,
      catalog: catalog.value,
      eventHistory: eventValues.historyOf(entity.entityId),
      selfId: fillStore.session?.entityId ?? "",
    });
    if (!answer.isOk) return refusal(t(answer.whyKey));

    // "Loslassen: Aktivieren in „Abends“ · als letzter Schritt"; with a choice "…, du wählst gleich"
    const { direct } = answer;
    const label = direct?.label;
    const what = label
      ? choiceText({ t, label, entityId: entity.entityId, stateText })
      : t(`flow.drop.new.${place.section}`);
    const last = t(`flow.drop.lastIn.${place.section}`);
    const context = direct ? last : t("flow.drop.youPick", { context: last });
    const text = t("flow.drop.sign.branch", { what, branch: place.name, context });
    return { text, isOk: true, isSingle: true };
  }

  /** The tiles of the places on the page by key (`SlotTileChoices`). */
  const ends = new Map<string, TileAppend>();
  function registerEnd(key: string, append: TileAppend): () => void {
    ends.set(key, append);
    return () => {
      if (ends.get(key) === append) ends.delete(key);
    };
  }

  function drop(key: string, drag: Drag, tile: HTMLElement): void {
    const entity = plainDrag.dragged.value;
    plainDrag.markDrop();
    if (!entity || statusOf(key, drag)?.isOk !== true) return;
    // Nothing is marked, so the list stays as it was (Fund 28), and the flow neither opens nor
    // moves: the tile's own end puts it in (Fund 36)
    ends.get(key)?.(entity.entityId, tile);
  }

  return { isSlotTile, statusOf, drop, registerEnd };
}
