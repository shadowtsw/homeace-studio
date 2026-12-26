import { nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";

import {
  DRAG_KIND,
  DROP_READY,
  useDragSession,
  type Drag,
  type DropStatus,
  type DropZone,
} from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { isMultiple } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { flashElement } from "@/utils/flash";
import { thingWordKey } from "@/utils/blueprints/ingredientText";
import { selfKindOf } from "@/utils/blueprints/slotTileDrop";
import {
  TILE_DROP,
  TILE_REFUSAL,
  tileDropFor,
  type TileDragged,
  type TileDrop,
  type TileRefusal,
} from "@/utils/blueprints/tileDrop";

import { useSlotTileDrop, type TileDropPlaces } from "./useSlotTileDrop";

export type FillTileDrop = {
  /** For `v-drop-zone` on the tile of an ingredient. */
  zoneOf: (key: string) => DropZone;
  /** While a row is dragged: `is-drop-ok`, with `is-drop-over` under the pointer, or `is-drop-no`. */
  classOf: (key: string) => string;
};

const DROP_TEXT = {
  [TILE_DROP.insert]: "drag.tileInsert",
  [TILE_DROP.replace]: "drag.tileReplace",
  [TILE_DROP.add]: "drag.tileAdd",
} as const;
/** The marked tile takes a row that does not fit the filter, and says so (Fund 44). */
const MISFIT_TEXT = {
  [TILE_DROP.insert]: "drag.tileInsertAnyway",
  [TILE_DROP.replace]: "drag.tileReplaceAnyway",
  [TILE_DROP.add]: "drag.tileAddAnyway",
} as const;
const REFUSAL_TEXT = {
  [TILE_REFUSAL.taken]: "drag.why.tileTaken",
  [TILE_REFUSAL.misfit]: "drag.why.tileMisfit",
  [TILE_REFUSAL.otherKind]: "drag.why.tileMisfit",
  [TILE_REFUSAL.noThing]: "drag.why.tileNoThing",
} as const;
/** Another domain: "Passt nicht zu „…“: gesucht ist ein Bewegungsmelder" where the field has a word (0.18). */
const WANTED_TEXT = { one: "drag.why.tileMisfitWanted", many: "drag.why.tileMisfitWantedMany" };
/** The open entry on a tile of its own values (A4, 0.17.2). */
const SELF_TEXT = {
  automation: "drag.why.tileSelf.automation",
  script: "drag.why.tileSelf.script",
} as const;

/**
 * Only rows of a list: entities, devices and areas of the fill list (a target takes all three,
 * Fund 59), and entries of the normal list (helpers, scenes, scripts, automations), which count as
 * their entity (0.17.1, Fund 47).
 */
function tileDraggedOf(drag: Drag | null): TileDragged | null {
  if (!drag) return null;
  const { kind, id } = drag;
  if (kind === DRAG_KIND.entity || kind === DRAG_KIND.device || kind === DRAG_KIND.area) {
    return { kind, id };
  }
  return kind === DRAG_KIND.entry ? { kind: "entity", id } : null;
}

/**
 * Filling in a blueprint (0.17-Fund 2): a row of the list column dragged onto a tile, in addition
 * to the click. Fitting tiles light up dashed, the one under the pointer solid, the others step
 * back; the chip at the pointer says "Loslassen: in „…“ einsetzen", or in grey why not. The marked
 * tile also takes a row that does not fit the filter, like a click ("Loslassen: trotzdem in „…“
 * einsetzen", Fund 44). Letting go
 * never marks the tile nor changes the list (Fund 28): only a click on a tile does.
 *
 * The tile of a place for own steps hands it to its place instead (Fund 26, `useSlotTileDrop`).
 * In the values of a finished entry (A4) every tile behaves as while filling in (0.17.1, Fund 47):
 * a single field is replaced, a list gets one more, a value may become a helper, the rest says why
 * not in grey, the open entry itself too; the change waits for "In HA speichern".
 */
export function useFillTileDrop(places: TileDropPlaces): FillTileDrop {
  const { t } = useI18n();
  const fillStore = useBlueprintFillStore();
  const dragSession = useDragSession();
  const plainDrag = usePlainEntityDrag();
  const slotDrop = useSlotTileDrop(places);
  /** The tile under the pointer, for the solid outline. */
  const overKey = ref<string | null>(null);
  const zones = new Map<string, DropZone>();

  function answerFor(key: string, dragged: TileDragged): TileDrop | null {
    // The form being filled in (A3) or the values of a finished entry (A4)
    const session = fillStore.session;
    const ingredient = session?.recipe.ingredients.find((item) => item.key === key);
    if (!session || !ingredient) return null;
    return tileDropFor({
      ingredient,
      recipe: session.recipe,
      value: session.values[key],
      home: fillStore.home,
      dragged,
      isMarked: session.marked === key,
      selfId: session.entityId,
    });
  }

  /** Why not, in grey; another domain names what the field asks for when there is a word for it. */
  function refusalText(
    refusal: TileRefusal,
    ingredient: Ingredient | undefined,
    name: string,
  ): string {
    if (refusal === TILE_REFUSAL.self) {
      return t(SELF_TEXT[selfKindOf(fillStore.session?.entityId ?? "")]);
    }
    const wordKey =
      ingredient && refusal === TILE_REFUSAL.otherKind ? thingWordKey(ingredient) : null;
    if (!ingredient || wordKey === null) return t(REFUSAL_TEXT[refusal], { name });
    const text = isMultiple(ingredient.selector) ? WANTED_TEXT.many : WANTED_TEXT.one;
    return t(text, { name, word: t(wordKey) });
  }

  function statusOf(key: string, answer: TileDrop): DropStatus {
    const ingredient = fillStore.session?.recipe.ingredients.find((item) => item.key === key);
    const name = ingredient?.name ?? key;
    if ("refusal" in answer) {
      return { text: refusalText(answer.refusal, ingredient, name), isOk: false, isSingle: true };
    }
    const texts = answer.isMisfit ? MISFIT_TEXT : DROP_TEXT;
    return { text: t(texts[answer.kind], { name }), isOk: true, isSingle: true };
  }

  /** What letting go of `drag` on the tile of `key` does; null when it is not its business. */
  function statusFor(key: string, drag: Drag): DropStatus | null {
    if (slotDrop.isSlotTile(key)) return slotDrop.statusOf(key, drag);
    if (!fillStore.session) return null;
    // A block of a flow stays in its flow (0.17.0, Fund 14): refused by name
    if (drag.kind === DRAG_KIND.block) {
      return { text: t("drag.why.blockOnlyFlow"), isOk: false, isSingle: true };
    }
    const dragged = tileDraggedOf(drag);
    const answer = dragged ? answerFor(key, dragged) : null;
    return answer ? statusOf(key, answer) : null;
  }

  function zoneOf(key: string): DropZone {
    const known = zones.get(key);
    if (known) return known;
    const zone: DropZone = {
      ready(drag) {
        const status = statusFor(key, drag);
        if (!status) return DROP_READY.none;
        return status.isOk ? DROP_READY.ok : DROP_READY.no;
      },
      over(drag) {
        const status = statusFor(key, drag);
        if (status) overKey.value = key;
        return status;
      },
      leave() {
        if (overKey.value === key) overKey.value = null;
      },
      drop(drag) {
        if (overKey.value === key) overKey.value = null;
        if (slotDrop.isSlotTile(key)) {
          slotDrop.drop(key, drag);
          return;
        }
        const dragged = tileDraggedOf(drag);
        if (dragged?.kind === DRAG_KIND.entity) plainDrag.markDrop();
        const answer = dragged ? answerFor(key, dragged) : null;
        if (!answer || "refusal" in answer) return;
        // The value goes in and flashes; marking stays a click's (Fund 28): the list stays as it was
        fillStore.session?.setValue(key, answer.value);
        void nextTick(() =>
          flashElement(document.querySelector<HTMLElement>(`[data-tile="${CSS.escape(key)}"]`)),
        );
      },
    };
    zones.set(key, zone);
    return zone;
  }

  function classOf(key: string): string {
    const drag = dragSession.active.value;
    const status = drag ? statusFor(key, drag) : null;
    if (!status) return "";
    if (!status.isOk) return "is-drop-no";
    return overKey.value === key ? "is-drop-ok is-drop-over" : "is-drop-ok";
  }

  return { zoneOf, classOf };
}
