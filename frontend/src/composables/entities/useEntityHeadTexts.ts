import { computed, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

type EntityHeadTexts = {
  fallbackIcon: ComputedRef<string>;
  domainLabel: ComputedRef<string>;
  /** The state in words; null for a disabled entity or one without a state. */
  stateText: ComputedRef<string | null>;
  /** Another active entity has its full name: the ID under the title says which of the two it is. */
  isDouble: ComputedRef<boolean>;
  /** "Zustand: Aus · Flur", or why there is none. */
  stateLine: ComputedRef<string>;
};

/** What the head of an entity's details says about it. */
export function useEntityHeadTexts(entity: Ref<EntityOption>): EntityHeadTexts {
  const { t, te } = useI18n();
  const lookups = useLookupsStore();
  const currentStateText = useCurrentStateText();

  const fallbackIcon = computed(() => DOMAIN_ICON[entity.value.domain] ?? FALLBACK_DOMAIN_ICON);
  const domainLabel = computed(() => {
    const key = `picker.kinds.${entity.value.domain}`;
    return te(key) ? t(key) : entity.value.domain;
  });
  const stateText = computed(() =>
    entity.value.isDisabled ? null : currentStateText(entity.value) || null,
  );
  const isDouble = computed(() => lookups.doubleNameIds.has(entity.value.entityId));
  const stateLine = computed(() => {
    const state = entity.value.isDisabled
      ? t("entity.noStateDisabled")
      : t("entity.stateLine", { state: stateText.value ?? t("detail.none") });
    return [state, entity.value.areaName].filter(Boolean).join(" · ");
  });

  return { fallbackIcon, domainLabel, stateText, isDouble, stateLine };
}
