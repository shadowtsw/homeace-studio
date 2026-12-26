<template>
  <span class="entity-list-row__name-text">{{ entity.shortName }}</span>
  <span v-if="entity.isDisabled" class="entity-list-row__badge">
    {{ t("entityRow.disabled") }}
  </span>
  <!-- Pale like every row that cannot join; the sign says why this one (0.16.3, Dummy 83) -->
  <span v-else-if="isMember" class="entity-list-row__badge">
    {{ t("entityRow.member") }}
  </span>
  <span
    v-if="entity.isHidden"
    class="mdi mdi-eye-off-outline entity-list-row__mark"
    :title="t('entityRow.hidden')"
    :aria-label="t('entityRow.hidden')"
  />
  <span
    v-if="isFavorite"
    class="mdi mdi-star entity-list-row__star"
    :title="t('entityRow.favorite')"
    :aria-label="t('entityRow.favorite')"
  />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { EntityOption } from "@/types/editor";

/** The name of an entity row and the signs after it (disabled, member, hidden, favorite). */
defineProps<{
  entity: EntityOption;
  /** Marked as favorite in HomeAce Studio. */
  isFavorite: boolean;
  /** Already in the open group: the sign "Mitglied" next to the name. */
  isMember: boolean;
}>();

const { t } = useI18n();
</script>

<style scoped>
/* Disabled: HA does not load it, so it cannot go into a flow; grey, never dragged. */
.entity-list-row--disabled .entity-list-row__name-text,
/* Cannot join the open group: pale like disabled, but still opened and dragged (the sign says why) */
.entity-list-row--misfit .entity-list-row__name-text {
  color: var(--faint);
}

.entity-list-row__badge {
  flex: none;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-11);
  font-weight: 600;
}

.entity-list-row__mark {
  flex: none;
  color: var(--faint);
  font-size: var(--font-size-13);
}

.entity-list-row__star {
  flex: none;
  color: var(--kind-automation);
  font-size: var(--font-size-13);
}

/* Only the name shortens; the marks after it stay visible. */
.entity-list-row__name-text {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
}
</style>
