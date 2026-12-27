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
    <template v-if="open">
      <span class="detail-fold-rail__icon" :class="open.tone" aria-hidden="true">
        <AppIcon :icon="open.icon" :fallback="open.fallback" />
      </span>
      <span class="detail-fold-rail__name">{{ open.name }}</span>
    </template>
    <template v-else-if="card">
      <span class="detail-fold-rail__icon" aria-hidden="true">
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
import { useOpenTabLook } from "@/composables/detailTabs/useOpenTabLook";
import { CHECKUP_CARD_ICON } from "@/constants/checkup";
import { CATEGORY_FILTER } from "@/constants/entries";
import { ENTITY_ID } from "@/core/entityId";
import { useCheckupStore } from "@/stores/checkupStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useLayoutStore } from "@/stores/layoutStore";
import { useStudioStore } from "@/stores/studioStore";
import { cardTitleKey } from "@/utils/checkup/cards";

/**
 * The folded details as a slim strip at the right (owner 29.11., dummy version 35): it names what
 * is open (of several open tabs the active one) or the check-up card, with its icon, so the list
 * can stay wide while entries change ("Details beim Öffnen eines Eintrags: eingeklappt lassen"). A click unfolds the details.
 */
const { t } = useI18n();
const layout = useLayoutStore();
const studio = useStudioStore();
const detailTabs = useDetailTabsStore();
const { lookOf } = useOpenTabLook();
const checkup = useCheckupStore();

const open = computed(() => {
  const entityId = studio.selectedEntityId;
  return entityId && ENTITY_ID.test(entityId) ? lookOf(entityId) : null;
});
/** In the check-up without an open entry the details show the chosen card. */
const card = computed(() =>
  studio.category === CATEGORY_FILTER.checkup && !open.value && !detailTabs.isEmptyInFront
    ? checkup.card
    : null,
);
const cardTitle = computed(() => (card.value ? t(cardTitleKey(card.value)) : ""));
const name = computed(() => open.value?.name ?? (card.value ? cardTitle.value : ""));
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

/* A card and a plain entity have no color of a kind */
.detail-fold-rail__icon:not([class*="kind-"]) {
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
