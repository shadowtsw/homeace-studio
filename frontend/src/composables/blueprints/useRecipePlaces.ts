import { computed, nextTick, onScopeDispose, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { RecipeZone } from "@/components/blueprints/recipe/RecipeCard.vue";
import type { TileWindow } from "@/composables/blueprints/useTileWindow";
import {
  DRAG_KIND,
  DROP_READY,
  pressToDrag,
  refusalKeyOf,
  useDragSession,
  type DropZone,
} from "@/composables/dragDrop/useDragSession";
import {
  fixLockOf,
  MOVE_REFUSAL,
  modeOf,
  moveRefusal,
  PLACE_MODE,
  placesOf,
  type IngredientMove,
  type PlaceMode,
} from "@/core/blueprints/recipe/ownEdit";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { flashElement } from "@/utils/flash";
import { placeMenu } from "@/composables/blueprints/placeMenu";
import { hasDifferentValues } from "@/utils/blueprints/reopenPlace";
import { moveByOne, moveToIndex, placeAt, type TileLine } from "@/utils/blueprints/tileOrder";
import * as placeId from "@/utils/blueprints/placeId";
import { capitalize } from "@/utils/text";

export type RecipePlacesOptions = {
  /** The own blueprint being edited; none while only looking or filling in. */
  draft: () => OwnDraft | null | undefined;
  isAuthoring: ComputedRef<boolean>;
  byKey: ComputedRef<Map<string, Ingredient>>;
  fixedByPath: ComputedRef<Map<string, FixedPlace>>;
  marked: Ref<string | null>;
  markedFixed: Ref<string | null>;
  tileWindow: Ref<TileWindow | null>;
  /** Opens the window at the tile of a place, or only shows the tile; once the card shows it. */
  openWindowAt: (id: string, options?: { isNameFocused?: boolean }) => void;
  showTileAt: (id: string) => void;
  isFixedMissing: (path: string) => boolean;
};

const ZONE_MODE: Record<RecipeZone, PlaceMode> = {
  required: PLACE_MODE.required,
  optional: PLACE_MODE.optional,
  fixed: PLACE_MODE.fixed,
};

/**
 * An own blueprint in RecipeView (scenes B, E): where a place gets its value. A place is
 * `in:<key>` (an ingredient) or `fx:<path>` (a fixed value); it changes mode through the window,
 * by dragging its tile into a group of the card, or through its context menu (Fest · Optional ·
 * Pflicht · "Bearbeiten …").
 */
export function useRecipePlaces({
  draft,
  isAuthoring,
  byKey,
  fixedByPath,
  marked,
  markedFixed,
  tileWindow,
  openWindowAt,
  showTileAt,
  isFixedMissing,
}: RecipePlacesOptions) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  const contextMenu = useContextMenuStore();
  const dragSession = useDragSession();

  /** The mode of a place now (`in:<key>` / `fx:<path>`); null when it is gone. */
  function modeNow(id: string): PlaceMode | "slot" | null {
    if (placeId.isFixed(id))
      return fixedByPath.value.has(placeId.keyOf(id)) ? PLACE_MODE.fixed : null;
    const ingredient = byKey.value.get(placeId.keyOf(id));
    if (!ingredient) return null;
    return ingredient.field === "slot" ? "slot" : modeOf(ingredient);
  }

  /** May the place go to this mode, and if not, why (in plain words). */
  function canMode(id: string, mode: PlaceMode): { isOk: boolean; text: string } {
    const now = modeNow(id);
    if (now === null) return { isOk: false, text: "" };
    if (now === "slot") return { isOk: false, text: t("blueprints.own.lockSlot") };
    if (now === mode) return { isOk: false, text: t(`blueprints.own.already.${mode}`) };
    if (placeId.isFixed(id) && hasDifferentValues(draft(), placeId.keyOf(id)))
      return { isOk: false, text: t("blueprints.own.lockDifferent") };
    if (mode === PLACE_MODE.fixed) {
      const ingredient = byKey.value.get(placeId.keyOf(id));
      const lock = ingredient ? fixLockOf(ingredient) : null;
      if (lock) return { isOk: false, text: t(`blueprints.own.lock${capitalize(lock)}`) };
    }
    return { isOk: true, text: t(`blueprints.own.dropTo.${mode}`) };
  }

  /** Changes a place; the place stays marked, a new ingredient gets its name typed right away. */
  function applyMode(id: string, mode: PlaceMode): void {
    const current = draft();
    if (!current || !canMode(id, mode).isOk) return;
    if (placeId.isFixed(id)) {
      const fixed = fixedByPath.value.get(placeId.keyOf(id));
      if (!fixed) return;
      const key = own.setMode(current, { fixed }, mode);
      if (!key) return;
      markedFixed.value = null;
      marked.value = key;
      openWindowAt(placeId.ingredient(key), { isNameFocused: true });
      return;
    }
    const key = placeId.keyOf(id);
    const [first] = placesOf(current.recipe, key);
    const isWindowHere = tileWindow.value?.id === id;
    own.setMode(current, { key }, mode);
    // Its open window follows the tile into the new group, Fest too; without one the tile is shown
    // there (its group opens). Another tile's window stays (Fund 35)
    if (mode !== PLACE_MODE.fixed) {
      (isWindowHere ? openWindowAt : showTileAt)(id);
      return;
    }
    marked.value = null;
    markedFixed.value = first ?? null;
    // A fixed value without a value gets its window too, so it can be given right away
    if (first && (isWindowHere || isFixedMissing(first))) openWindowAt(placeId.fixed(first));
    else if (first) showTileAt(placeId.fixed(first));
    else if (isWindowHere) tileWindow.value = null;
  }

  // ---- Dragging a place into a group of the card ----

  /** The zone under the pointer, as `<zone>|<group>`. */
  const overZone = ref<string | null>(null);
  /** Where a dragged tile would stand in its group (Fund 22): a bar in the window's coordinates. */
  const line = ref<TileLine | null>(null);
  let pending: IngredientMove | null = null;
  const placeDrag = computed(() =>
    dragSession.active.value?.kind === DRAG_KIND.place ? dragSession.active.value : null,
  );

  function placeName(id: string): string {
    if (placeId.isFixed(id)) return fixedByPath.value.get(placeId.keyOf(id))?.title ?? "";
    return byKey.value.get(placeId.keyOf(id))?.name ?? "";
  }

  // ---- The order of the tiles inside their group (Fund 22) ----

  /** The tiles that stand together with a tile in the card (the page's own boxes). */
  type TileGroup = { id: string; big: string; keys: string[]; container: HTMLElement };

  function tileGroupOf(key: string): TileGroup | null {
    const tile = document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(key)}"]`);
    const container = tile?.closest<HTMLElement>("[data-reorder-group]") ?? null;
    return container ? tileGroupIn(container) : null;
  }

  function tileGroupIn(container: HTMLElement): TileGroup {
    const id = container.dataset.reorderGroup ?? "";
    const keys = [...container.querySelectorAll<HTMLElement>(":scope > [data-tile]")].map(
      (tile) => tile.dataset.tile ?? "",
    );
    return { id, big: id.split(":")[0] ?? id, keys, container };
  }

  /** The group of a dragged tile of the card; null for a fixed value or a tile out of sight. */
  function dragGroupOf(drag: { kind: string; id: string }): TileGroup | null {
    if (drag.kind !== DRAG_KIND.place || !placeId.isIngredient(drag.id)) return null;
    return tileGroupOf(placeId.keyOf(drag.id));
  }

  /** The bigger group a drop place stands for: the one the card calls it. */
  function bigGroupOf(name: RecipeZone, group?: string): string {
    return group ?? (name === "required" ? "need" : name === "fixed" ? "fixed" : "settings");
  }

  /** Why a tile may not go to the place (grey), or the move; the line is set on the way. */
  function overOwnGroup(
    drag: { id: string },
    group: TileGroup,
    point: { element: Element; x: number; y: number },
  ): { text: string; isOk: boolean } {
    pending = null;
    line.value = null;
    const key = placeId.keyOf(drag.id);
    // Another section of the settings is a group of its own in HA's form
    const hit = point.element.closest<HTMLElement>("[data-reorder-group]");
    if (hit && hit.dataset.reorderGroup !== group.id) {
      return { text: t("blueprints.own.order.section"), isOk: false };
    }
    const boxes = [...group.container.querySelectorAll<HTMLElement>(":scope > [data-tile]")].map(
      (tile) => tile.getBoundingClientRect(),
    );
    const spot = placeAt({ boxes, x: point.x, y: point.y });
    const move = spot ? moveToIndex({ keys: group.keys, key, at: spot.at }) : null;
    if (!spot || !move) return { text: t("blueprints.own.order.same"), isOk: false };
    const refusal = draftRefusal(move);
    if (refusal) return { text: refusal, isOk: false };
    pending = move;
    line.value = spot.line;
    return { text: t("blueprints.own.order.sign"), isOk: true };
  }

  /** The draft's own check (a section of HA's form), in words; null when the move is fine. */
  function draftRefusal(move: IngredientMove): string | null {
    const current = draft();
    if (!current) return t("blueprints.own.order.same");
    const refusal = moveRefusal(current.recipe, move);
    if (refusal === MOVE_REFUSAL.section) return t("blueprints.own.order.section");
    return refusal ? t("blueprints.own.order.same") : null;
  }

  /** Puts the tile where the move says; the tile blinks there. */
  function applyMove(move: IngredientMove): void {
    const current = draft();
    if (!current || draftRefusal(move)) return;
    own.moveTile(current, move);
    void nextTick(() => {
      const moved = document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(move.key)}"]`);
      moved?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      flashElement(moved);
    });
  }

  function pressPlace(event: PointerEvent, id: string): void {
    if (!draft()) return;
    pressToDrag(event, () => ({
      kind: DRAG_KIND.place,
      id,
      ids: [id],
      look: { icon: null, fallback: "mdi-drag", tone: "", name: placeName(id) },
    }));
  }

  /** One drop place per group of the card: the page asks `zoneOf(zone, group)` for each. */
  const zones = new Map<string, DropZone>();

  function makeZone(name: RecipeZone, group: string): DropZone {
    const key = `${name}|${group}`;
    return {
      ready(drag) {
        if (refusalKeyOf(drag.kind)) return DROP_READY.no;
        if (drag.kind !== DRAG_KIND.place) return DROP_READY.none;
        const mine = dragGroupOf(drag);
        // Its own group: the tiles stand in a new order there (needs another tile to pass)
        if (mine?.big === group) return mine.keys.length > 1 ? DROP_READY.ok : DROP_READY.no;
        return canMode(drag.id, ZONE_MODE[name]).isOk ? DROP_READY.ok : DROP_READY.no;
      },
      over(drag, point) {
        // A device of the fill list never goes into a group of an own blueprint, nor a blueprint
        const refusal = refusalKeyOf(drag.kind);
        if (refusal) return { text: t(refusal), isOk: false, isSingle: true };
        if (drag.kind !== DRAG_KIND.place) return null;
        overZone.value = key;
        const mine = dragGroupOf(drag);
        if (mine?.big === group) {
          return { ...overOwnGroup(drag, mine, point), isSingle: true };
        }
        pending = null;
        line.value = null;
        const answer = canMode(drag.id, ZONE_MODE[name]);
        // The same mode in the other group: "Optional" holds both, what a tile is decides its kind
        if (mine && modeNow(drag.id) === ZONE_MODE[name]) {
          return { text: t("blueprints.own.order.kind"), isOk: false, isSingle: true };
        }
        return { text: answer.text, isOk: answer.isOk, isSingle: true };
      },
      leave() {
        if (overZone.value === key) overZone.value = null;
        pending = null;
        line.value = null;
      },
      drop(drag) {
        overZone.value = null;
        const move = pending;
        pending = null;
        line.value = null;
        if (drag.kind !== DRAG_KIND.place) return;
        if (move && dragGroupOf(drag)?.big === group) {
          applyMove(move);
          return;
        }
        applyMode(drag.id, ZONE_MODE[name]);
      },
    };
  }

  function zoneOf(name: RecipeZone, group?: string): DropZone {
    const big = bigGroupOf(name, group);
    const key = `${name}|${big}`;
    if (!zones.has(key)) zones.set(key, makeZone(name, big));
    return zones.get(key) as DropZone;
  }

  function zoneClass(name: RecipeZone, group?: string): string {
    const drag = placeDrag.value;
    if (!drag) return "";
    const big = bigGroupOf(name, group);
    const mine = dragGroupOf(drag);
    const key = `${name}|${big}`;
    if (mine?.big === big) {
      if (mine.keys.length < 2) return "is-drop-no";
      return overZone.value === key ? "is-drop-ok is-drop-over" : "is-drop-ok";
    }
    if (!canMode(drag.id, ZONE_MODE[name]).isOk) return "is-drop-no";
    return overZone.value === key ? "is-drop-ok is-drop-over" : "is-drop-ok";
  }

  /** A tile of an own blueprint: its context menu, and a press may drag it. */
  function tileAttrs(id: string): Record<string, unknown> {
    return {
      "data-ctx": `place:${id}`,
      onPointerdown: (event: PointerEvent) => pressPlace(event, id),
    };
  }

  // ---- The context menu of a place (right click, long press) ----

  function menuOf(id: string) {
    if (!draft() || modeNow(id) === null) return null;
    const now = modeNow(id);
    const modes: PlaceMode[] = [PLACE_MODE.fixed, PLACE_MODE.optional, PLACE_MODE.required];
    const lines = modes.map((mode) => {
      const answer = canMode(id, mode);
      const isNow = now === mode;
      return {
        id: mode,
        label: t(`blueprints.own.mode${capitalize(mode)}`),
        icon: isNow ? "mdi-check" : undefined,
        isDisabled: !answer.isOk && !isNow,
        sub: !answer.isOk && !isNow ? answer.text : undefined,
      };
    });
    // One tile forward or back in its group, where there is room (Fund 22)
    const group = placeId.isIngredient(id) ? tileGroupOf(placeId.keyOf(id)) : null;
    const key = placeId.keyOf(id);
    const order = [
      ...(group && moveByOne({ keys: group.keys, key, direction: -1 })
        ? [{ id: "forward", label: t("blueprints.own.order.forward"), icon: "mdi-arrow-up" }]
        : []),
      ...(group && moveByOne({ keys: group.keys, key, direction: 1 })
        ? [{ id: "back", label: t("blueprints.own.order.back"), icon: "mdi-arrow-down" }]
        : []),
    ];
    return {
      title: placeName(id),
      items: [
        ...lines,
        ...order,
        { id: "edit", label: t("blueprints.own.editPlace"), icon: "mdi-pencil-outline" },
      ],
      onPick: (picked: string) => {
        contextMenu.close();
        if (picked === "edit") {
          const isIngredient = placeId.isIngredient(id);
          marked.value = isIngredient ? placeId.keyOf(id) : null;
          markedFixed.value = isIngredient ? null : placeId.keyOf(id);
          openWindowAt(id);
          return;
        }
        if ((picked === "forward" || picked === "back") && group) {
          const move = moveByOne({
            keys: group.keys,
            key,
            direction: picked === "forward" ? -1 : 1,
          });
          if (move) applyMove(move);
          return;
        }
        const chosen = lines.find((item) => item.id === picked);
        if (chosen && !chosen.isDisabled && !chosen.icon) applyMode(id, picked as PlaceMode);
      },
    };
  }

  watch(
    isAuthoring,
    (isOn) => {
      if (isOn) placeMenu.value = menuOf;
      else if (placeMenu.value === menuOf) placeMenu.value = null;
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    if (placeMenu.value === menuOf) placeMenu.value = null;
  });

  return { applyMode, pressPlace, zoneOf, zoneClass, tileAttrs, line };
}
