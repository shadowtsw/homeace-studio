import { useReconciling } from "@/composables/detailCache/useReconciling";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { DETAIL_KIND } from "@/constants/detailCache";

/**
 * Nothing of a plain entity is saved while its properties stand there from before and HA has not
 * answered: these saves carry no "changed from what", so the last one would win over a newer name.
 */
export const useEntitySaveLock = (entityId: () => string): ReturnType<typeof useBlockedReason> =>
  useBlockedReason(useReconciling({ entityId, kinds: [DETAIL_KIND.properties] }).saveBlock, {
    briefBlockOf: entityId,
  });
