import { nextTick, triggerRef } from "vue";

import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useContextMenuStore, type OpenContextMenu } from "@/stores/contextMenuStore";
import { useStudioStore } from "@/stores/studioStore";
import {
  CONTEXT_KIND,
  contextKey,
  CTX_ATTR,
  CTX_BUTTON_ATTR,
  parseContextKey,
} from "@/utils/contextMenu";
import { isSameThing, type ListChanges, type Listed } from "@/utils/entries/listChanges";
import { followedIds } from "@/utils/entries/selection";

/** The list that changed: entries, or plain entities. */
type RowKind = typeof CONTEXT_KIND.entry | typeof CONTEXT_KIND.entity;

type Changes = ListChanges<Listed>;

/** The row (or its "⋮") a menu hangs on, once the page shows the new list; a row gone: as before. */
function anchorOf({ anchor, key }: OpenContextMenu): HTMLElement {
  const attr = anchor.hasAttribute(CTX_BUTTON_ATTR) ? CTX_BUTTON_ATTR : CTX_ATTR;
  if (anchor.isConnected && anchor.getAttribute(attr) === key) return anchor;
  return document.querySelector<HTMLElement>(`[${attr}="${CSS.escape(key)}"]`) ?? anchor;
}

/**
 * What the user holds of the list's rows: the ticks, the row being dragged and the row whose context
 * menu is open. With every fresh list they stay with their entry, also under a new entity ID, and end
 * when it is gone. Else the next click or drop would hit whoever has the ID now, and the backend
 * would take it for meant: the list names that one's own ID then (Fund 135, counter-review 290).
 */
export function useHeldRows() {
  const studio = useStudioStore();
  const contextMenu = useContextMenuStore();
  const { active, cancel } = useDragSession();
  const { dragged } = usePlainEntityDrag();

  function followDrag(kind: RowKind, changes: Changes): void {
    const option = dragged.value;
    const moved =
      option &&
      changes.renamed.find((one) =>
        isSameThing({ entityId: one.from, registryId: one.registryId }, option),
      );
    if (option && moved) dragged.value = { ...option, entityId: moved.to };

    const drag = active.value;
    if (drag?.kind !== DRAG_KIND[kind]) return;
    const [id] = followedIds(new Set([drag.id]), changes);
    // Nothing left to drop: back to where it was, as with Escape
    if (!id) return cancel();
    drag.id = id;
    drag.ids = [...followedIds(new Set(drag.ids), changes)];
    triggerRef(active);
  }

  function followMenu(kind: RowKind, changes: Changes): void {
    const menu = contextMenu.current;
    const row = menu && parseContextKey(menu.key);
    if (!menu || row?.kind !== kind) return;

    const ticked = kind === CONTEXT_KIND.entry ? studio.checkedIds : studio.checkedEntityIds;
    const [id] = followedIds(new Set([row.id]), changes);
    // A menu of one row knows nothing of the others; one of the ticked rows acts on all of them
    if (id === row.id && !ticked.has(id)) return;
    const key = id ? contextKey({ kind, id }) : null;
    const model = key ? menu.resolve?.(key) : null;
    if (!key || !model) return contextMenu.close();

    const box = menu.anchor.getBoundingClientRect();
    contextMenu.current = {
      ...menu,
      ...model,
      key,
      point: menu.point ?? { x: box.left, y: box.bottom },
    };
    void nextTick(() => {
      const shown = contextMenu.current;
      if (shown?.key === key) shown.anchor = anchorOf(shown);
    });
  }

  /** Call with the fresh list in place, before anything else reads it. */
  function follow(kind: RowKind, changes: Changes): void {
    if (changes.renamed.length + changes.gone.length === 0) return;
    if (kind === CONTEXT_KIND.entry) studio.followChecked(changes);
    else studio.followCheckedEntities(changes);
    followDrag(kind, changes);
    followMenu(kind, changes);
  }

  return { follow };
}
