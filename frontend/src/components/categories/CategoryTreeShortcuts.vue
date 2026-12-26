<template>
  <CategoryTreeSpecial
    icon="mdi-apps"
    :label="t('nav.all')"
    :is-active="selected === CATEGORY_FILTER.all"
    @click="emit('select', CATEGORY_FILTER.all)"
  >
    <span class="category-tree__count">{{ totalCount }}</span>
  </CategoryTreeSpecial>

  <CategoryTreeSpecial
    icon="mdi-star-outline"
    :label="t('nav.favorites')"
    :is-active="selected === CATEGORY_FILTER.favorites"
    @click="emit('select', CATEGORY_FILTER.favorites)"
  >
    <span class="category-tree__count">{{ favoriteCount }}</span>
  </CategoryTreeSpecial>

  <!-- Blueprints (0.17 scene A1): where they lie and who uses them -->
  <CategoryTreeSpecial
    icon="mdi-floor-plan"
    :label="t('nav.blueprints')"
    :is-active="selected === CATEGORY_FILTER.blueprints"
    data-nav="blueprints"
    @click="emit('select', CATEGORY_FILTER.blueprints)"
  >
    <span
      v-if="brokenBlueprintCount > 0"
      class="mdi mdi-alert-circle-outline category-tree__broken"
      role="img"
      :title="brokenTitle"
      :aria-label="brokenTitle"
    />
    <span v-if="blueprintCount !== null" class="category-tree__count">{{ blueprintCount }}</span>
  </CategoryTreeSpecial>

  <CategoryTreeSpecial
    icon="mdi-shield-check-outline"
    :label="t('nav.checkup')"
    :is-active="selected === CATEGORY_FILTER.checkup"
    @click="emit('select', CATEGORY_FILTER.checkup)"
  >
    <span
      v-if="checkupCount !== null"
      class="category-tree__badge"
      :class="{ 'category-tree__badge--ok': checkupCount === 0 }"
    >
      <span v-if="checkupCount === 0" class="mdi mdi-check" />
      <template v-else>{{ checkupCount }}</template>
    </span>
  </CategoryTreeSpecial>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";

import CategoryTreeSpecial from "./CategoryTreeSpecial.vue";

/** The nodes on top of the navigation that stay in both views: all, favorites, blueprints, check-up. */
const props = defineProps<{
  selected: string;
  totalCount: number;
  favoriteCount: number;
  /** Findings of the check-up; null while not loaded yet. */
  checkupCount: number | null;
  /** Installed blueprints; null until they have loaded. */
  blueprintCount: number | null;
  /** Blueprints HA cannot load: the node says so with a red sign (dummy version 36). */
  brokenBlueprintCount: number;
}>();

const emit = defineEmits<{
  select: [path: string];
}>();

const { t } = useI18n();
const brokenTitle = computed(() =>
  t(
    "blueprints.list.brokenCount",
    { count: props.brokenBlueprintCount },
    props.brokenBlueprintCount,
  ),
);
</script>

<style scoped>
.category-tree__badge {
  display: grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.category-tree__badge--ok {
  background: var(--ok-soft);
  color: var(--ok);
}

/* More specific than the faint symbols of CategoryTreeSpecial (`:deep(.mdi)`), or the sign stays pale */
.category-tree__special .category-tree__broken.mdi {
  color: var(--err);
  font-size: var(--font-size-15);
}

/* The same for the check of a clean check-up badge: it takes the badge's green (--ok) */
.category-tree__special .category-tree__badge .mdi {
  color: inherit;
}

.category-tree__count {
  color: var(--faint);
  font-size: var(--font-size-12);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
</style>
