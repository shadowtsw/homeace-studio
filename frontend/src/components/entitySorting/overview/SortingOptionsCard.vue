<template>
  <!-- Settings that apply at once: rows with text left and the control right, the heading above
       the card (docs/ui/layout.md → "Edit fields", SettingsRow) -->
  <div class="sorting-options">
    <FormSection :title="t('entitySorting.overview.optionsTitle')" is-rows>
      <SettingsRow
        :title="t('entitySorting.overview.technical')"
        :hint="t('entitySorting.overview.technicalHint')"
      >
        <template v-if="sorting.options.isTechnicalSeparate" #below>
          <label class="sorting-options__folder">
            {{ t("entitySorting.overview.technicalInto") }}
            <input
              class="field-input"
              :value="sorting.options.technicalFolder"
              :aria-label="t('entitySorting.overview.technicalFolder')"
              @change="
                (event) =>
                  sorting.setOptions({ technicalFolder: (event.target as HTMLInputElement).value })
              "
            />
          </label>
        </template>
        <SwitchToggle
          :model-value="sorting.options.isTechnicalSeparate"
          :label="t('entitySorting.overview.technical')"
          @update:model-value="(value) => sorting.setOptions({ isTechnicalSeparate: value })"
        />
      </SettingsRow>
      <SettingsRow
        :title="t('entitySorting.overview.includeHidden')"
        :hint="t('entitySorting.overview.includeHiddenHint', { count: stats.hidden }, stats.hidden)"
      >
        <SwitchToggle
          :model-value="sorting.options.includeHidden"
          :label="t('entitySorting.overview.includeHidden')"
          @update:model-value="(value) => sorting.setOptions({ includeHidden: value })"
        />
      </SettingsRow>
      <SortingAreaParentOption />
    </FormSection>

    <FormSection :title="t('entitySorting.overview.keptTitle')" is-rows>
      <div class="sorting-options__kept">
        <span>{{ t("entitySorting.overview.rejected", { count: rejectedCount }) }}</span>
        <button
          v-if="rejectedCount"
          class="btn btn--sm"
          type="button"
          @click="sorting.resetRejected()"
        >
          {{ t("entitySorting.overview.reset") }}
        </button>
      </div>
      <div class="sorting-options__kept">
        <span>{{ t("entitySorting.overview.ignoredCount", { count: stats.ignored }) }}</span>
        <button
          v-if="stats.ignored"
          class="btn btn--sm"
          type="button"
          @click="sorting.resetIgnored()"
        >
          {{ t("entitySorting.overview.reset") }}
        </button>
      </div>
      <div class="sorting-options__kept">
        <span v-if="sorting.lastRun">
          {{
            t("entitySorting.overview.lastRun", {
              when: formatWhen(sorting.lastRun.at),
              entities: t(
                "entitySorting.entities",
                { count: sorting.lastRun.moves.length },
                sorting.lastRun.moves.length,
              ),
            })
          }}
        </span>
        <span v-else>{{ t("entitySorting.overview.lastRunNone") }}</span>
        <button
          v-if="sorting.lastRun"
          class="btn btn--sm"
          type="button"
          :disabled="busy.isBusy(BUSY_KEY.sortingUndo)"
          :aria-busy="busy.isBusy(BUSY_KEY.sortingUndo)"
          @click="emit('undo')"
        >
          <span class="mdi mdi-undo" />{{ t("entitySorting.overview.undo") }}
        </button>
      </div>
    </FormSection>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormSection from "@/components/common/FormSection.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEntitySortingStore } from "@/stores/entitySortingStore";
import type { SortingOverview } from "@/utils/entitySorting/overview";

import SortingAreaParentOption from "./SortingAreaParentOption.vue";

/** Step 1, the second card: the options of this run and what the tool keeps between runs. */
defineProps<{
  stats: SortingOverview;
}>();

const emit = defineEmits<{
  undo: [];
}>();

const { t, locale } = useI18n();
const sorting = useEntitySortingStore();
const busy = useBusyStore();

/** "26.11.26, 14:20" in the UI language. */
function formatWhen(at: string): string {
  return new Date(at).toLocaleString(locale.value, { dateStyle: "short", timeStyle: "short" });
}

const rejectedCount = computed(() =>
  [...sorting.rejected.values()].reduce((sum, paths) => sum + paths.size, 0),
);
</script>

<style scoped>
.sorting-options {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.sorting-options__folder {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.sorting-options__kept {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  font-size: var(--font-size-13-5);
}

.sorting-options__kept + .sorting-options__kept {
  border-top: 1px solid var(--line);
}
</style>
