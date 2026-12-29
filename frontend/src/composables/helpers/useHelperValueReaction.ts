import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEntriesStore } from "@/stores/entriesStore";

const STATE_ON = "on";

/**
 * "Darauf reagiert …": the switched-on automations that have the helper as a trigger, said before
 * the click. Null when there is none.
 */
export function useHelperValueReaction(entityId: () => string): ComputedRef<string | null> {
  const dependencies = useDependenciesStore();
  const entries = useEntriesStore();
  const { t } = useI18n();

  return computed(() => {
    const { current } = dependencies;
    if (current?.entityId !== entityId()) return null;

    const reacting = current.usedBy.filter(
      (user) =>
        user.roles.includes("trigger") &&
        entries.entries.some((item) => item.entityId === user.entityId && item.state === STATE_ON),
    );
    const [first, ...others] = reacting;
    if (!first) return null;

    return others.length
      ? t("helperValue.reactsMore", { name: first.name, n: others.length })
      : t("helperValue.reactsOne", { name: first.name });
  });
}
