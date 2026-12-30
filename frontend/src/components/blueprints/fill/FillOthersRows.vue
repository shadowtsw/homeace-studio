<template>
  <!-- Mounted without rows too, so opened stays open when they come back (a group changes live) -->
  <template v-if="rows.length > 0">
    <template v-if="isShown">
      <FillOthersNote :ingredient="ingredient" :groups="groups" :has-kept="hasKept" />
      <FillListRow
        v-for="row in rows.slice(0, limit)"
        :key="rowKeyOf(row)"
        :row="row"
        :is-chosen="isChosen(row)"
        v-bind="blockedOf(row.id)"
        :area-name="areaName(row.areaId)"
        @toggle="emit('toggle', row)"
      />
      <p v-if="rows.length > limit" class="fill-list__say" data-fill-more>
        {{ t("blueprints.fill.list.more", { count: rows.length - limit }) }}
      </p>
    </template>
    <button
      v-else
      type="button"
      class="pick-row fill-list__row"
      data-fill-show-others
      @click="isShown = true"
    >
      <span class="pick-icon fill-list__icon"><span class="mdi mdi-dots-horizontal" /></span>
      <span class="pick-main fill-list__main">
        <span class="pick-clip fill-list__name">{{ t("blueprints.fill.list.showOthers") }}</span>
      </span>
    </button>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { FillRow } from "@/utils/blueprints/fillCandidates";
import type { GroupNotes } from "@/utils/blueprints/groupNotes";
import { rowKeyOf } from "@/utils/blueprints/targetCandidates";

import FillListRow from "./FillListRow.vue";
import FillOthersNote from "./FillOthersNote.vue";

/**
 * "Passt eigentlich nicht" (0.17-Fund 44), on request: the same domain of another class, maker or
 * integration, and a value of another domain set before, ticked with a triangle (0.18). Moved out
 * of `BlueprintFillList`; the parent gives it a new key per ingredient, so it starts folded. It
 * stays mounted while it has no rows: a group whose members change can leave and come back (a
 * group that fits for a moment, then has no members), and opened must stay open (0.18).
 */
const props = defineProps<{
  ingredient: Ingredient;
  rows: readonly FillRow[];
  groups: GroupNotes;
  isChosen: (row: FillRow) => boolean;
  blockedOf: (id: string) => object;
  areaName: (areaId: string | null) => string | null;
  limit: number;
}>();
const emit = defineEmits<{ toggle: [row: FillRow] }>();

const { t } = useI18n();
const isShown = ref(false);
const hasKept = computed(() => props.rows.some((row) => row.isOtherKind));
</script>
