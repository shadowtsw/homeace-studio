<template>
  <button
    type="button"
    class="detail-fold-rail"
    :title="label"
    :aria-label="label"
    aria-expanded="false"
    @click="layout.isDetailFolded = false"
  >
    <span class="mdi mdi-chevron-left detail-fold-rail__chevron" aria-hidden="true" />
    <template v-if="entry">
      <span class="detail-fold-rail__icon" :class="`kind-${entry.kind}`" aria-hidden="true">
        <AppIcon :icon="entry.icon" :fallback="ENTRY_KIND_ICON[entry.kind]" />
      </span>
      <span class="detail-fold-rail__name">{{ entry.name }}</span>
    </template>
    <template v-else-if="card">
      <span class="detail-fold-rail__icon detail-fold-rail__icon--card" aria-hidden="true">
        <span class="mdi" :class="CHECKUP_CARD_ICON[card]" />
      </span>
      <span class="detail-fold-rail__name">{{ cardTitle }}</span>
    </template>
    <span v-else class="detail-fold-rail__name detail-fold-rail__name--none">
      {{ t("detail.foldedNone") }}
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import AppIcon from "@/components/common/AppIcon.vue";
import { CHECKUP_CARD_ICON } from "@/constants/checkup";
import { CATEGORY_FILTER, ENTRY_KIND_ICON } from "@/constants/entries";
import { useCheckupStore } from "@/stores/checkupStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLayoutStore } from "@/stores/layoutStore";
import { useStudioStore } from "@/stores/studioStore";
import { cardTitleKey } from "@/utils/checkup/cards";

/**
 * The folded details as a slim strip at the right (owner 29.11., dummy version 35): it names what
 * is open, the entry or the check-up card, with its icon, so the list can stay wide while entries
 * change ("Details beim Öffnen eines Eintrags: eingeklappt lassen"). A click unfolds the details.
 */
const { t } = useI18n();
const layout = useLayoutStore();
const studio = useStudioStore();
const entriesStore = useEntriesStore();
const checkup = useCheckupStore();

const entry = computed(
  () => entriesStore.entries.find((item) => item.entityId === studio.selectedEntityId) ?? null,
);
/** In the check-up without an open entry the details show the chosen card. */
const card = computed(() =>
  studio.category === CATEGORY_FILTER.checkup && !entry.value ? checkup.card : null,
);
const cardTitle = computed(() => (card.value ? t(cardTitleKey(card.value)) : ""));
const name = computed(() => entry.value?.name ?? (card.value ? cardTitle.value : ""));
const label = computed(() =>
  name.value ? t("detail.unfoldNamed", { name: name.value }) : t("detail.unfold"),
);
</script>

<style scoped>
/* Fills the rail column of the studio grid; the name runs top to bottom. */
.detail-fold-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 0;
  padding: 10px 0 14px;
  border: 0;
  border-left: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--muted);
  cursor: pointer;
}

.detail-fold-rail:hover {
  background: var(--sunken);
  color: var(--fg);
}

.detail-fold-rail__chevron {
  font-size: var(--font-size-18);
}

.detail-fold-rail__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-15);
}

.detail-fold-rail__icon--card {
  background: var(--sunken);
  color: var(--muted);
}

.detail-fold-rail__name {
  min-height: 0;
  overflow: hidden;
  writing-mode: vertical-rl;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--fg);
  font-size: var(--font-size-13);
  font-weight: 600;
}

.detail-fold-rail__name--none {
  color: var(--faint);
  font-weight: 500;
}
</style>
