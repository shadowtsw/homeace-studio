<template>
  <!-- A long list in groups, from the inside out, each folded by its head (0.17.1, Fund 53) -->
  <template v-if="groups">
    <template v-for="group in groups" :key="group.key">
      <ListGroupHead
        :name="nameOf(group)"
        :count="group.total"
        :is-open="folds.isOpen(group.key)"
        data-fill-group
        :data-fill-group-key="group.key"
        :data-fill-area-group="group.folder === null ? (group.areaId ?? '') : undefined"
        @toggle="folds.toggle(group.key)"
      />
      <template v-if="folds.isOpen(group.key)">
        <FillListRow
          v-for="row in group.rows"
          :key="rowKeyOf(row)"
          :row="row"
          :is-chosen="isChosen(row)"
          v-bind="blockedOf(row.id)"
          :area-name="group.folder ? areaName(row.areaId) : null"
          @toggle="emit('toggle', row)"
        />
      </template>
    </template>
  </template>
  <!-- A short list: the same order without heads, the place stands in the row -->
  <template v-else>
    <FillListRow
      v-for="row in flat"
      :key="rowKeyOf(row)"
      :row="row"
      :is-chosen="isChosen(row)"
      v-bind="blockedOf(row.id)"
      :area-name="areaName(row.areaId)"
      @toggle="emit('toggle', row)"
    />
  </template>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import ListGroupHead from "@/components/entries/list/ListGroupHead.vue";
import { CATEGORY_SEPARATOR } from "@/constants/entries";
import { useGroupFolds } from "@/composables/entryList/useGroupFolds";
import { useFillHome } from "@/composables/blueprints/useFillHome";
import { useLayoutStore } from "@/stores/layoutStore";
import { LONG_FILL_LIST, type FillRow, type FillScope } from "@/utils/blueprints/fillCandidates";
import { rowKeyOf } from "@/utils/blueprints/targetCandidates";
import {
  limitGroups,
  orderFillRows,
  startingHome,
  type FillGroup,
} from "@/utils/blueprints/fillOrder";

import FillListRow from "./FillListRow.vue";

/**
 * The fitting rows of the fill list in the order of the navigation's view: "Ordner" from the own
 * folder outwards, "Bereiche" from the own area. A long list has heads you can fold (open at the
 * start; a search opens all, each can be folded again; what you fold stays folded until another
 * tile is marked); a short one
 * (up to `LONG_FILL_LIST`) the same order without heads. Sorted first, then cut to `limit`.
 */
const props = defineProps<{
  rows: readonly FillRow[];
  scope: FillScope;
  /** Whether the value names the row (a target by the key of its kind, Fund 59). */
  isChosen: (row: FillRow) => boolean;
  /** What a row that cannot go in says (`useSlotList.blockedOf`). */
  blockedOf: (id: string) => object;
  areaName: (areaId: string | null) => string | null;
  limit: number;
  /** The search text: a search opens every head, each can be folded again (as in the normal list). */
  search: string;
  /** Another tile marked: what was folded opens again. */
  resetKey: string | undefined;
}>();

const emit = defineEmits<{ toggle: [row: FillRow] }>();

const { t } = useI18n();
const layout = useLayoutStore();
const home = useFillHome();

const folds = useGroupFolds({
  isSearching: computed(() => props.search !== ""),
  search: toRef(props, "search"),
  resetOn: () => props.resetKey,
});

const ordered = computed(() =>
  limitGroups(
    orderFillRows({
      rows: props.rows,
      view: layout.navMode,
      home: startingHome({
        home: home.value,
        folder: props.scope.kind === "folder" ? props.scope.path : undefined,
      }),
      nameOf: (areaId) => props.areaName(areaId) ?? areaId,
    }),
    props.limit,
  ),
);
/** Heads only in a long list and not when the navigation already points at one area. */
const groups = computed(() =>
  props.rows.length > LONG_FILL_LIST && props.scope.kind !== "area" ? ordered.value : null,
);
const flat = computed(() => ordered.value.flatMap((group) => group.rows));

/** "House › Terrace"; things without a folder name their area and say so; no area: "Ohne Bereich". */
function nameOf(group: FillGroup): string {
  if (group.folder) return group.folder.split(CATEGORY_SEPARATOR).join(" › ");
  const area = props.areaName(group.areaId) ?? t("blueprints.fill.list.noArea");

  return group.isWithoutFolder ? t("blueprints.fill.list.groupNoFolder", { name: area }) : area;
}
</script>
