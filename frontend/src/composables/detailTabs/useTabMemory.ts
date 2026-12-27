import type { ComputedRef, Ref, ShallowRef } from "vue";

import {
  jumpTo,
  rememberIn,
  stepBack,
  tabWith,
  withTrail,
  type OpenTab,
  type TabList,
  type TabMemory,
} from "@/utils/detailTabs/tabList";
import { isEntryStep, type AnyStep, type PageStep, type TrailStep } from "@/utils/detailTabs/trail";

type UseTabMemoryOptions = {
  /** The open tabs. */
  list: ShallowRef<TabList>;
  /** The list of one that takes their place while they rest. */
  resting: ShallowRef<TabList>;
  isLive: ComputedRef<boolean>;
  current: ComputedRef<OpenTab>;
  /** New entity IDs by the old one. */
  movedIds: ReadonlyMap<string, string>;
  isEmptyInFront: Ref<boolean>;
  /** Selects an entry as the store's own doing. */
  select: (entityId: string | null) => void;
  pickPage: (page: PageStep) => void;
};

type EntryMemory = { entityId: string } & Partial<TabMemory>;

/** What a tab remembers about its entry, and the ways back from it (part of `detailTabsStore`). */
export function useTabMemory({
  list,
  resting,
  isLive,
  current,
  movedIds,
  isEmptyInFront,
  select,
  pickPage,
}: UseTabMemoryOptions) {
  /** Notes how an entry is looked at now, in its tab. Nothing is remembered while the tabs rest. */
  function remember({ entityId, ...memory }: EntryMemory): void {
    if (!isLive.value) return;
    // The detail notes the place it was scrolled to once the new ID shows, still under the old one
    const movedId = tabWith(list.value, entityId) ? null : movedIds.get(entityId);
    list.value = rememberIn(list.value, { entityId: movedId ?? entityId, ...memory });
  }

  /**
   * How the open entry was left, to show it that way again; null for one just opened. While the tabs
   * rest that is only the tab a way back leads to, and only once.
   */
  function takeMemory(entityId: string): TabMemory | null {
    const tab = current.value;
    if (tab.entityId !== entityId) return null;
    if (!isLive.value) resting.value = rememberIn(resting.value, { entityId, view: null });

    const { view, scrollTop, runId } = tab;
    return { view, scrollTop, runId };
  }

  /** A link to another detail: it opens with a way back to where the link was. */
  function jump({ from, to }: { from: TrailStep; to: string }): void {
    const target = isLive.value ? list : resting;
    target.value = jumpTo(target.value, { from, to });
    select(to);
  }

  /** "← …": to an entry, a card or a blueprint; `left` is the way that is left from there. */
  function goBack({ step, left }: { step: AnyStep; left: readonly AnyStep[] }): void {
    const target = isLive.value ? list : resting;
    if (isEntryStep(step)) {
      target.value = stepBack(target.value, { step, left });
      select(step.entityId);
      return;
    }

    target.value = withTrail(target.value, left);
    pickPage(step);
    isEmptyInFront.value = false;
    select(null);
  }

  return { remember, takeMemory, jump, goBack };
}
