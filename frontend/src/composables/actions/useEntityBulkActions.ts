import { useMeantIds } from "@/composables/actions/useMeantIds";
import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { bulkToast } from "@/composables/actions/enabledToast";
import { updateEntities } from "@/services/entitiesService";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useToastStore } from "@/stores/toastStore";
import type { BulkEntityChanges, BulkEntityResult } from "@/types/entity";
import type { ThingRef } from "@/utils/entries/listChanges";
import { chunked } from "@/utils/list";

/** The backend changes at most this many entities per request (docs/api.md → Entities). */
const BULK_MAX = 200;

/** Runs one change with an error toast (`useEntityActions.run`). @returns Whether it worked. */
type Run = (action: () => Promise<void>) => Promise<boolean>;

/** The same change for several ticked entities: "Bereich", "Weitere …" and the labels. */
export function useEntityBulkActions({ run }: { run: Run }) {
  const detail = useEntityDetailStore();
  const extras = useEntityExtrasStore();
  const toasts = useToastStore();

  /** Ticked entities in "Bereich" or "Weitere …"; null while that dialog is closed. */
  const { entityOf } = useKnownEntries();
  const area = useMeantIds(entityOf);
  const more = useMeantIds(entityOf);

  /**
   * In requests of at most 200. One that HA refuses never stops the rest; the toast says how many
   * worked and why the first other one did not.
   *
   * @returns The results, one per entity; empty when the request itself failed.
   */
  async function applyTo({
    entities,
    changes,
  }: {
    entities: readonly ThingRef[];
    changes: BulkEntityChanges;
  }): Promise<BulkEntityResult[]> {
    const results: BulkEntityResult[] = [];

    await run(async () => {
      for (const part of chunked({ items: entities, size: BULK_MAX })) {
        results.push(...(await updateEntities({ entities: part, changes })));
      }
      toasts.show(bulkToast(results));
      if (changes.isFavorite !== undefined || changes.note !== undefined) await extras.load();
      void detail.refresh();
    });
    return results;
  }

  /** "Bereich" for several: own areas, or their devices' when asked to. */
  async function confirmBulkArea(changes: {
    areaId: string | null;
    useDeviceArea: boolean;
  }): Promise<void> {
    if (!area.ids.value) return;
    const results = await applyTo({ entities: area.refsOf(area.ids.value), changes });
    if (results.length > 0) area.close();
  }

  async function confirmBulkMore(changes: BulkEntityChanges): Promise<void> {
    if (!more.ids.value) return;
    const results = await applyTo({ entities: more.refsOf(more.ids.value), changes });
    if (results.length > 0) more.close();
  }

  return {
    applyTo,
    bulkAreaIds: area.ids,
    openBulkArea: area.open,
    cancelBulkArea: area.close,
    confirmBulkArea,
    bulkMoreIds: more.ids,
    openBulkMore: more.open,
    cancelBulkMore: more.close,
    confirmBulkMore,
  };
}
