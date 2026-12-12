import { computed, ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { fetchEntityProperties } from "@/services/entitiesService";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Entry } from "@/types/entry";

/**
 * The sentence in the delete dialog of a "Schalter als …" helper (0.17): the switch is seen again,
 * or stays hidden because the user hid it. HA shows it again only if HA hid it, so the switch's
 * `hiddenBy` is read when the dialog opens; "" for any other entry.
 */
export function useSwitchAsBack({ deleting }: { deleting: Ref<Entry | null> }) {
  const { t } = useI18n();
  const lookups = useLookupsStore();

  /** Who hid the switch behind the helper being deleted. */
  const switchHiddenBy = ref<{ switchId: string; hiddenBy: string | null } | null>(null);

  watch(deleting, async (entry) => {
    const switchId = entry?.switchAs?.switchId;
    switchHiddenBy.value = null;
    if (switchId === undefined) return;
    try {
      const { hiddenBy } = await fetchEntityProperties(switchId);
      switchHiddenBy.value = { switchId, hiddenBy };
    } catch {
      // Without it the dialog says what happens when HA hid the switch, the usual case.
    }
  });

  const switchAsBack = computed(() => {
    const switchId = deleting.value?.switchAs?.switchId;
    if (switchId === undefined) return "";
    const name = lookups.entities.find((entity) => entity.entityId === switchId)?.name ?? switchId;
    const known = switchHiddenBy.value?.switchId === switchId ? switchHiddenBy.value : null;
    return known?.hiddenBy === "user"
      ? t("switchAs.deleteStaysHidden", { name })
      : t("switchAs.deleteShows", { name });
  });

  return { switchAsBack };
}
