<template>
  <!-- Mounted without rows too, so folded stays folded when they come back (live changes) -->
  <template v-if="rows.length > 0">
    <!-- Things that belong to no room: the same head as every group of the list, folded the same way -->
    <ListGroupHead
      :name="t('blueprints.fill.list.loose')"
      :count="rows.length"
      :is-open="folds.isOpen(KEY)"
      data-fill-loose
      @toggle="folds.toggle(KEY)"
    />
    <template v-if="folds.isOpen(KEY)">
      <FillListRow
        v-for="row in rows.slice(0, limit)"
        :key="rowKeyOf(row)"
        :row="row"
        :is-chosen="isChosen(row)"
        v-bind="blockedOf(row.id)"
        :area-name="null"
        @toggle="emit('toggle', row)"
      />
      <p v-if="rows.length > limit" class="fill-list__say" data-fill-more>
        {{ t("blueprints.fill.list.more", { count: rows.length - limit }) }}
      </p>
    </template>
  </template>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import ListGroupHead from "@/components/entries/list/ListGroupHead.vue";
import { useGroupFolds } from "@/composables/entryList/useGroupFolds";
import type { FillRow } from "@/utils/blueprints/fillCandidates";
import { rowKeyOf } from "@/utils/blueprints/targetCandidates";

import FillListRow from "./FillListRow.vue";

/** The rows "Gehört zu keinem Raum" (0.17.1, Code-Prüfung D7): a head like the other groups have. */
const props = defineProps<{
  rows: readonly FillRow[];
  /** Whether the value names the row (a target by the key of its kind, Fund 59). */
  isChosen: (row: FillRow) => boolean;
  blockedOf: (id: string) => object;
  limit: number;
  /** The search text: a search opens the head, it can be folded again. */
  search: string;
  /** Another tile marked: what was folded opens again. */
  resetKey: string | undefined;
}>();

const emit = defineEmits<{ toggle: [row: FillRow] }>();

const KEY = "loose";
const { t } = useI18n();
const folds = useGroupFolds({
  isSearching: computed(() => props.search !== ""),
  search: toRef(props, "search"),
  resetOn: () => props.resetKey,
});
</script>
