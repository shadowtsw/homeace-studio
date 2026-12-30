import { shallowRef, type ShallowRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  DRAG_KIND,
  DROP_READY,
  refusalKeyOf,
  type Drag,
  type DropReady,
  type DropStatus,
  type DropZone,
} from "@/composables/dragDrop/useDragSession";
import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import type { OpenTab } from "@/utils/detailTabs/tabList";

import { useKnownEntries } from "./useKnownEntries";
import { useOpenTabLook } from "./useOpenTabLook";

/** Beside the tabs ("+" and the free space of the row): every entry gets a tab of its own. */
export const NEW_TAB = "new";

/** Where a drop goes: a tab, a new one, or null while this place has nothing to do with the tabs. */
type TabDropTarget = OpenTab | typeof NEW_TAB | null;

/** What a place says to a drag, before any pointer: one rule for `ready` and `over`. */
type Answer = { ready: DropReady; status: DropStatus | null };

type TabDrop = {
  /** What letting go does here, or why not; only while the pointer is over the place. */
  sign: ShallowRef<DropStatus | null>;
  /** For `v-drop-zone`. */
  zone: DropZone;
};

const NOTHING: Answer = { ready: DROP_READY.none, status: null };

/**
 * A place of the open tabs that takes dragged entries and plain entities, everything the details can
 * open: one of the tabs, the space beside them, the window of an empty tab. An entry open already is
 * shown in its tab, never in a second one, and one that is gone since the drag began opens nothing.
 */
export function useTabDrop(target: () => TabDropTarget): TabDrop {
  const { t } = useI18n();
  const detailTabs = useDetailTabsStore();
  const { knownOf } = useKnownEntries();
  const { lookOf } = useOpenTabLook();
  const sign = shallowRef<DropStatus | null>(null);

  const yes = (text: string): DropStatus => ({ text, isOk: true });
  const no = (text: string): DropStatus => ({ text, isOk: false });
  const isOpen = (entityId: string) => detailTabs.tabs.some((tab) => tab.entityId === entityId);

  function besideTabs(ids: readonly string[]): DropStatus {
    const count = ids.filter((id) => !isOpen(id)).length;
    // Several rows also use the empty tabs (`openDropped`)
    const empty = detailTabs.tabs.filter((tab) => tab.entityId === null).length;
    const room = MAX_OPEN_TABS - detailTabs.tabs.length + (ids.length > 1 ? empty : 0);

    if (count === 0) return yes(t("drag.tabShow"));
    if (room === 0) return no(t("openTabs.full", { max: MAX_OPEN_TABS }));
    if (count > room) return no(t("drag.why.tabsLeft", { count: room }, room));
    return yes(t("drag.tabNew", { count }, count));
  }

  function ontoTab(ids: readonly string[], { entityId }: OpenTab): DropStatus {
    if (ids.length > 1) return no(t("drag.why.tabTakesOne"));
    if (ids.every(isOpen)) return yes(t("drag.tabShow"));
    if (entityId === null) return yes(t("drag.tabHere"));
    return yes(t("drag.tabReplace", { name: lookOf(entityId).name }));
  }

  function statusOf(ids: readonly string[], to: OpenTab | typeof NEW_TAB): DropStatus {
    if (ids.length === 0) return no(t("flow.gone"));
    return to === NEW_TAB ? besideTabs(ids) : ontoTab(ids, to);
  }

  function answer({ kind, ids }: Drag): Answer {
    const to = target();
    if (!to) return NOTHING;
    // The ID of a device, an area or a block is no entity ID: refused by name
    const refusal = refusalKeyOf(kind);
    if (refusal) return { ready: DROP_READY.no, status: { ...no(t(refusal)), isSingle: true } };
    // Folders are sorted, tiles of an own blueprint go into its groups: no business of the tabs
    if (kind !== DRAG_KIND.entry && kind !== DRAG_KIND.entity) return NOTHING;

    const status = statusOf(knownOf(ids), to);
    return { ready: status.isOk ? DROP_READY.ok : DROP_READY.no, status };
  }

  const zone: DropZone = {
    ready: (drag) => answer(drag).ready,
    over(drag) {
      sign.value = answer(drag).status;
      return sign.value;
    },
    leave() {
      sign.value = null;
    },
    drop({ ids }) {
      sign.value = null;
      const to = target();
      const known = knownOf(ids);
      const [first] = known;
      if (to === NEW_TAB) detailTabs.openMany(known);
      else if (to && first !== undefined) detailTabs.replace({ key: to.key, entityId: first });
    },
  };

  return { sign, zone };
}
