import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import type { GoodToKnowTopic } from "@/constants/settings";
import { useSurroundingsStore } from "@/stores/surroundingsStore";

/** The sentences a "Gut zu wissen" text leaves open, because they depend on where HomeAce runs. */
export type BackupTexts = { withoutHa: string; backup: string };

/**
 * What a topic says about HA's backups, and about HomeAce opened without HA. In HomeAce's own
 * container HA's backups do not cover it, so the folder to back up is named; and as everybody logs
 * in there, the settings always follow the user. Before the container has said its folder, neither
 * sentence is there: no word is better than a promise HA's backups do not keep.
 */
export function useBackupTexts(topic: MaybeRefOrGetter<GoodToKnowTopic>): ComputedRef<BackupTexts> {
  const { t, te } = useI18n();
  const surroundings = useSurroundingsStore();
  /** Empty for a topic without this sentence. */
  const sentence = (name: keyof BackupTexts): string => {
    const key = `settings.goodToKnow.${toValue(topic)}.${name}`;
    return te(key) ? t(key) : "";
  };

  return computed(() => {
    const { container } = surroundings;
    if (container)
      return {
        withoutHa: "",
        backup: t("settings.goodToKnow.ownBackup", { folder: container.dataFolder }),
      };

    if (surroundings.isContainerUnread) return { withoutHa: "", backup: "" };

    return { withoutHa: sentence("withoutHa"), backup: sentence("backup") };
  });
}
