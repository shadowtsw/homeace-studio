import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type { RecipeZone } from "@/components/blueprints/RecipeCard.vue";
import {
  DRAG_KIND,
  DROP_READY,
  pressToDrag,
  refusalKeyOf,
  useDragSession,
  type DropZone,
} from "@/composables/dragDrop/useDragSession";
import { fixLockOf, modeOf, PLACE_MODE, placesOf, type PlaceMode } from "@/core/blueprints/ownEdit";
import type { Ingredient } from "@/core/blueprints/recipe";
import { useContextMenuStore } from "@/stores/contextMenuStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { placeMenu } from "@/utils/blueprints/placeMenu";

/** The window at a tile of the recipe card: `in:<key>` or `fx:<path>`. */
export type TileWindow = { id: string; anchor: HTMLElement; isNameFocused?: boolean };

export type RecipePlacesOptions = {
  /** The own blueprint being edited; none while only looking or filling in. */
  draft: () => OwnDraft | null | undefined;
  isAuthoring: ComputedRef<boolean>;
  byKey: ComputedRef<Map<string, Ingredient>>;
  fixedByPath: ComputedRef<Map<string, FixedPlace>>;
  marked: Ref<string | null>;
  markedFixed: Ref<string | null>;
  tileWindow: Ref<TileWindow | null>;
  /** Opens the window at the tile of a place, once the card shows it. */
  openWindowAt: (id: string, options?: { isNameFocused?: boolean }) => void;
  isFixedMissing: (path: string) => boolean;
};

const ZONE_MODE: Record<RecipeZone, PlaceMode> = {
  required: PLACE_MODE.required,
  optional: PLACE_MODE.optional,
  fixed: PLACE_MODE.fixed,
};

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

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
  isFixedMissing,
}: RecipePlacesOptions) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  const contextMenu = useContextMenuStore();
  const dragSession = useDragSession();

  /** The mode of a place now (`in:<key>` / `fx:<path>`); null when it is gone. */
  function modeNow(id: string): PlaceMode | "slot" | null {
    if (id.startsWith("fx:")) return fixedByPath.value.has(id.slice(3)) ? PLACE_MODE.fixed : null;
    const ingredient = byKey.value.get(id.slice(3));
    if (!ingredient) return null;
    return ingredient.field === "slot" ? "slot" : modeOf(ingredient);
  }

  /** May the place go to this mode, and if not, why (in plain words). */
  function canMode(id: string, mode: PlaceMode): { isOk: boolean; text: string } {
    const now = modeNow(id);
    if (now === null) return { isOk: false, text: "" };
    if (now === "slot") return { isOk: false, text: t("blueprints.own.lockSlot") };
    if (now === mode) return { isOk: false, text: t(`blueprints.own.already.${mode}`) };
    if (mode === PLACE_MODE.fixed) {
      const ingredient = byKey.value.get(id.slice(3));
      const lock = ingredient ? fixLockOf(ingredient) : null;
      if (lock) return { isOk: false, text: t(`blueprints.own.lock${capital(lock)}`) };
    }
    return { isOk: true, text: t(`blueprints.own.dropTo.${mode}`) };
  }

  /** Changes a place; the place stays marked, a new ingredient gets its name typed right away. */
  function applyMode(id: string, mode: PlaceMode): void {
    const current = draft();
    if (!current || !canMode(id, mode).isOk) return;
    if (id.startsWith("fx:")) {
      const fixed = fixedByPath.value.get(id.slice(3));
      if (!fixed) return;
      const key = own.setMode(current, { fixed }, mode);
      if (!key) return;
      markedFixed.value = null;
      marked.value = key;
      openWindowAt(`in:${key}`, { isNameFocused: true });
      return;
    }
    const key = id.slice(3);
    const paths = placesOf(current.recipe, key);
    own.setMode(current, { key }, mode);
    if (mode === PLACE_MODE.fixed) {
      marked.value = null;
      markedFixed.value = paths[0] ?? null;
      // A fixed value without a value: its window, so it can be given right away
      if (paths[0] && isFixedMissing(paths[0])) openWindowAt(`fx:${paths[0]}`);
      else tileWindow.value = null;
    } else if (tileWindow.value) {
      openWindowAt(id);
    }
  }

  // ---- Dragging a place into a group of the card ----

  const overZone = ref<RecipeZone | null>(null);
  const placeDrag = computed(() =>
    dragSession.active.value?.kind === DRAG_KIND.place ? dragSession.active.value : null,
  );

  function placeName(id: string): string {
    if (id.startsWith("fx:")) return fixedByPath.value.get(id.slice(3))?.title ?? "";
    return byKey.value.get(id.slice(3))?.name ?? "";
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

  const zones = Object.fromEntries(
    (Object.keys(ZONE_MODE) as RecipeZone[]).map((name): [RecipeZone, DropZone] => [
      name,
      {
        ready(drag) {
          if (refusalKeyOf(drag.kind)) return DROP_READY.no;
          if (drag.kind !== DRAG_KIND.place) return DROP_READY.none;
          return canMode(drag.id, ZONE_MODE[name]).isOk ? DROP_READY.ok : DROP_READY.no;
        },
        over(drag) {
          // A device of the fill list never goes into a group of an own blueprint, nor a blueprint
          const refusal = refusalKeyOf(drag.kind);
          if (refusal) return { text: t(refusal), isOk: false, isSingle: true };
          if (drag.kind !== DRAG_KIND.place) return null;
          overZone.value = name;
          const answer = canMode(drag.id, ZONE_MODE[name]);
          return { text: answer.text, isOk: answer.isOk, isSingle: true };
        },
        leave() {
          if (overZone.value === name) overZone.value = null;
        },
        drop(drag) {
          overZone.value = null;
          if (drag.kind !== DRAG_KIND.place) return;
          applyMode(drag.id, ZONE_MODE[name]);
        },
      },
    ]),
  ) as Record<RecipeZone, DropZone>;

  function zoneOf(name: RecipeZone): DropZone {
    return zones[name];
  }

  function zoneClass(name: RecipeZone): string {
    const drag = placeDrag.value;
    if (!drag) return "";
    if (!canMode(drag.id, ZONE_MODE[name]).isOk) return "is-drop-no";
    return overZone.value === name ? "is-drop-ok is-drop-over" : "is-drop-ok";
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
        label: t(`blueprints.own.mode${capital(mode)}`),
        icon: isNow ? "mdi-check" : undefined,
        isDisabled: !answer.isOk && !isNow,
        sub: !answer.isOk && !isNow ? answer.text : undefined,
      };
    });
    return {
      title: placeName(id),
      items: [
        ...lines,
        { id: "edit", label: t("blueprints.own.editPlace"), icon: "mdi-pencil-outline" },
      ],
      onPick: (picked: string) => {
        contextMenu.close();
        if (picked === "edit") {
          if (id.startsWith("in:")) {
            marked.value = id.slice(3);
            markedFixed.value = null;
          } else {
            marked.value = null;
            markedFixed.value = id.slice(3);
          }
          openWindowAt(id);
          return;
        }
        const line = lines.find((item) => item.id === picked);
        if (line && !line.isDisabled && !line.icon) applyMode(id, picked as PlaceMode);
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
  onBeforeUnmount(() => {
    if (placeMenu.value === menuOf) placeMenu.value = null;
  });

  return { applyMode, pressPlace, zoneOf, zoneClass, tileAttrs };
}
