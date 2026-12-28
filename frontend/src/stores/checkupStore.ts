import { defineStore } from "pinia";
import { computed, ref } from "vue";

import {
  CHECKUP_BATTERY,
  CHECKUP_CARDS,
  CHECKUP_TRASH,
  type CheckupCard,
} from "@/constants/checkup";
import {
  BANNERLESS_CHECKUP_KINDS,
  fetchCheckup,
  ignoreFinding,
  QUIET_CHECKUP_KINDS,
  restoreFindings,
  type CheckupFinding,
} from "@/services/checkupService";
import type { UnreadFlow } from "@/services/dependenciesService";
import { fetchTrash, type TrashItem } from "@/services/versionsService";
import { defaultCard } from "@/utils/checkup/cards";

import { useBatteryStore } from "./batteryStore";
import { BUSY_KEY, useBusyStore } from "./busyStore";
import { createFreshLoad } from "./freshLoad";

/**
 * The check-up: findings from HA and the trash, loaded in the background and after changes, and
 * the card the overview shows.
 */
export const useCheckupStore = defineStore("checkup", () => {
  const findings = ref<CheckupFinding[]>([]);
  const ignoredCount = ref(0);
  /** Disabled flows HomeAce could not read: "unbenutzt" is said without knowing them (0.17.3). */
  const unread = ref<UnreadFlow[]>([]);
  /** Deleted automations, scripts and scenes, kept 30 days ("Kürzlich gelöscht"). */
  const trash = ref<TrashItem[]>([]);
  const hasLoaded = ref(false);
  /** The card the user picked; null until then, so the first one with something to do shows. */
  const pickedCard = ref<CheckupCard | null>(null);

  /** Findings per entity, for the banner in the detail and red chips in the flow. */
  const byEntity = computed(() => {
    const map = new Map<string, CheckupFinding[]>();
    for (const finding of findings.value) {
      map.set(finding.entityId, [...(map.get(finding.entityId) ?? []), finding]);
    }
    return map;
  });

  const battery = useBatteryStore();

  function countOf(card: CheckupCard): number {
    if (card === CHECKUP_TRASH) return trash.value.length;
    if (card === CHECKUP_BATTERY) return battery.needsCareCount;
    return findings.value.filter((finding) => finding.kind === card).length;
  }

  const card = computed(
    (): CheckupCard =>
      pickedCard.value ??
      defaultCard({ cards: CHECKUP_CARDS, countOf }) ??
      CHECKUP_CARDS[0] ??
      CHECKUP_TRASH,
  );

  function pick(next: CheckupCard): void {
    pickedCard.value = next;
  }

  /**
   * Counts the requests to show the picked card from outside the check-up (`show`). The studio
   * watches it and opens the card like a click on it: on phones the detail layer comes up.
   */
  const showRequests = ref(0);

  /** Picks a card and asks the studio to show it (on phones too, not only the card list). */
  function show(next: CheckupCard): void {
    pick(next);
    showRequests.value += 1;
  }

  const trashLoad = createFreshLoad({
    read: async () => {
      trash.value = await fetchTrash();
    },
    onError: (error) => console.error("Loading the trash failed", error),
  });
  const { load: loadTrash } = trashLoad;

  /** The trash comes along. */
  const overviewLoad = createFreshLoad({
    read: async () => {
      const [overview] = await Promise.all([fetchCheckup(), loadTrash()]);
      findings.value = overview.findings;
      ignoredCount.value = overview.ignoredCount;
      unread.value = overview.unread ?? [];
      hasLoaded.value = true;
    },
    onError: (error) => console.error("Loading the check-up failed", error),
  });
  const { load, isLoading } = overviewLoad;

  function loadIfOwed(): void {
    overviewLoad.loadIfOwed();
    trashLoad.loadIfOwed();
  }

  /** Marked as waiting here, so its button spins in the card and in the banner alike. */
  async function ignore(key: string): Promise<void> {
    await useBusyStore().track(BUSY_KEY.ignoreFinding(key), () => ignoreFinding(key));
    findings.value = findings.value.filter((finding) => finding.key !== key);
    ignoredCount.value++;
    // The answer on its way still has the finding
    if (isLoading.value) void load();
  }

  async function restore(): Promise<void> {
    await restoreFindings();
    await load();
  }

  /**
   * An entry's findings for its banner and flow; kinds without a banner (an older version, a name
   * in the file the name field offers to align) left out.
   */
  function findingsFor(entityId: string | null | undefined): CheckupFinding[] {
    const found = entityId ? (byEntity.value.get(entityId) ?? []) : [];
    return found.filter((finding) => !BANNERLESS_CHECKUP_KINDS.has(finding.kind));
  }

  /** The number on "Durchsicht": findings that need a look, quiet kinds not counted. */
  const count = computed(
    () => findings.value.filter((finding) => !QUIET_CHECKUP_KINDS.has(finding.kind)).length,
  );

  return {
    findings,
    count,
    ignoredCount,
    unread,
    trash,
    isLoading,
    hasLoaded,
    card,
    countOf,
    pick,
    show,
    showRequests,
    load,
    loadTrash,
    loadIfOwed,
    ignore,
    restore,
    findingsFor,
  };
});
