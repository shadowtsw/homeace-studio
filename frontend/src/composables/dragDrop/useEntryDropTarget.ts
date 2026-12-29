import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import type { Entry } from "@/types/entry";

import {
  DRAG_KIND,
  DROP_READY,
  refusalKeyOf,
  type Drag,
  type DropReady,
  type DropStatus,
  type DropZone,
} from "./useDragSession";

type DropTarget = {
  /** True while an entry or entity it takes is over the target, for the highlight. */
  isDropOver: Ref<boolean>;
  /** For `v-drop-zone`. */
  zone: DropZone;
};

export type UseEntryDropTargetOptions = {
  /** The chip's text, "Loslassen: kommt nach „Haus“"; `count` rows come along. */
  text: (count: number) => string;
  /** Called with the entity ID when an entry is dropped here. */
  onEntryDropped: (entityId: string) => void;
  /**
   * Called for a plain entity (light, sensor …); without it, they are not taken (areas, for
   * example), and `plainRefusal` says why.
   */
  onPlainEntityDropped?: (entityId: string) => void;
  plainRefusal?: () => string;
  /**
   * A blueprint of the list (0.17-Fund 4), by its key: fill it in, landing here. Only folders
   * pass it; everywhere else a blueprint is refused in grey.
   */
  blueprint?: { text: () => string; onDropped: (key: string) => void };
  /**
   * The folder this is (null: "Ohne Kategorie"); rows that all lie there already are refused in
   * grey with "Liegt schon in …" (0.17.0, F5b: nothing silent). Areas leave it out.
   */
  folder?: { path: () => string | null; name: () => string };
  /**
   * The area this is (null: "Ohne Bereich"). Only the **own** area counts (0.17.1, Fund 48): rows
   * that all have it as their own are refused in grey, "Liegt schon in …", or on "Ohne Bereich"
   * "Hat keinen eigenen Bereich"; a row that only stands there derived may be dropped.
   */
  area?: {
    id: () => string | null;
    name: () => string;
    /** The own area of an entry, null when it has none. */
    ownAreaOf: (entityId: string) => string | null;
  };
};

/** What this target does with a drag, before any pointer: one rule for `ready` and `over`. */
type Answer = { ready: DropReady; status: DropStatus | null };

/**
 * A folder or area: takes dragged list entries, and plain entities when it can. Folders dragged
 * to be sorted pass through (`useFolderDrag`). It lights up from the start of a drag (`ready`).
 */
export function useEntryDropTarget({
  text,
  onEntryDropped,
  onPlainEntityDropped,
  plainRefusal,
  blueprint,
  folder,
  area,
}: UseEntryDropTargetOptions): DropTarget {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const moves = useMoveProgressStore();
  const isDropOver = ref(false);

  const no = (status: DropStatus | null): Answer => ({ ready: DROP_READY.no, status });

  /** What the lists have of a dragged row; undefined when they do not know it. */
  function listed(
    drag: Drag,
    id: string,
  ): Pick<Entry, "categoryPath" | "isInRegistry"> | undefined {
    if (drag.kind === DRAG_KIND.entry) {
      return entriesStore.entries.find((entry) => entry.entityId === id);
    }
    const known = [...lookups.entities, ...lookups.disabledEntities];
    return known.find((entity) => entity.entityId === id);
  }

  function answer(drag: Drag): Answer {
    if (drag.kind === DRAG_KIND.blueprint && blueprint) {
      return {
        ready: DROP_READY.ok,
        status: { text: blueprint.text(), isOk: true, isSingle: true },
      };
    }
    // A device ID is never an entity ID, a blueprint key never an entry: refused by name
    const refusal = refusalKeyOf(drag.kind);
    if (refusal) return no({ text: t(refusal), isOk: false, isSingle: true });
    // A tile of an own blueprint belongs to its recipe only, and says so here (0.17.3). Not in
    // `refusalKeyOf`: the groups of its recipe ask that first and would refuse their own tiles
    if (drag.kind === DRAG_KIND.place) {
      return no({ text: t("drag.why.tileOnlyGroup"), isOk: false, isSingle: true });
    }
    // Folders sort elsewhere
    if (drag.kind === DRAG_KIND.folder) return { ready: DROP_READY.none, status: null };
    if (drag.kind === DRAG_KIND.entity && !onPlainEntityDropped) {
      return plainRefusal
        ? no({ text: plainRefusal(), isOk: false })
        : { ready: DROP_READY.none, status: null };
    }
    // One move at a time: its rows are locked, and two runs could create the same folder
    if (moves.isBusy) return no({ text: t("drag.why.moving"), isOk: false });
    if (folder && drag.ids.every((id) => listed(drag, id)?.categoryPath === folder.path())) {
      const count = drag.ids.length;
      return no({
        text: t("drag.why.alreadyIn", { name: folder.name(), count }, count),
        isOk: false,
      });
    }
    if (area && drag.ids.every((id) => area.ownAreaOf(id) === area.id())) {
      const count = drag.ids.length;
      const refusal =
        area.id() === null
          ? t("drag.why.noOwnArea", { count }, count)
          : t("drag.why.alreadyIn", { name: area.name(), count }, count);
      return no({ text: refusal, isOk: false });
    }
    // From YAML without an ID of its own: HA has no place to keep a folder or an area for it (0.18)
    if (drag.ids.every((id) => listed(drag, id)?.isInRegistry === false)) {
      return no({ text: t(area ? "drag.why.yamlNoArea" : "drag.why.yamlNoFolder"), isOk: false });
    }
    return { ready: DROP_READY.ok, status: { text: text(drag.ids.length), isOk: true } };
  }

  const zone: DropZone = {
    ready: (drag) => answer(drag).ready,
    over(drag) {
      const { status } = answer(drag);
      isDropOver.value = status?.isOk === true;
      return status;
    },
    leave() {
      isDropOver.value = false;
    },
    drop(drag) {
      isDropOver.value = false;
      if (drag.kind === DRAG_KIND.blueprint) blueprint?.onDropped(drag.id);
      else if (drag.kind === DRAG_KIND.entity) onPlainEntityDropped?.(drag.id);
      // Only an entry is moved; any other kind never reaches the move
      else if (drag.kind === DRAG_KIND.entry) onEntryDropped(drag.id);
    },
  };

  return { isDropOver, zone };
}
