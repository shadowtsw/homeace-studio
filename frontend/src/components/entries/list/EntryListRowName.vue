<template>
  <EntryNameInput
    v-if="isRenaming"
    :entry="entry"
    :label="t('list.rename')"
    @save="(name) => emit('rename', name)"
    @cancel="emit('cancelRename')"
  />
  <span
    v-else
    class="entry-list-row__name-text"
    @dblclick.stop="!isTickClick($event) && entry.isInRegistry && emit('startRename')"
    >{{ entry.name }}</span
  >
  <span v-if="entry.isFavorite" class="mdi mdi-star entry-list-row__star" />
  <span
    v-if="battery.careByUser.has(entry.entityId)"
    class="mdi mdi-battery-alert-variant-outline entry-list-row__battery"
    :title="t('battery.listIcon')"
    :aria-label="t('battery.listIcon')"
  />
  <span
    v-if="blueprintTitle"
    class="mdi mdi-floor-plan entry-list-row__blueprint"
    :title="blueprintTitle"
    :aria-label="blueprintTitle"
    data-entry-blueprint
  />
  <span
    v-if="hasUnsavedChanges"
    class="entry-list-row__unsaved"
    :title="t('flow.unsaved')"
    :aria-label="t('flow.unsaved')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import EntryNameInput from "@/components/entries/EntryNameInput.vue";
import { useBatteryStore } from "@/stores/batteryStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import type { Entry } from "@/types/entry";
import { isTickClick } from "@/utils/entries/rowClick";

/** The name of an entry row and the marks after it (favorite, battery, blueprint, unsaved). */
const props = defineProps<{
  entry: Entry;
  /** The name is an input right now (double click, pencil or F2). */
  isRenaming?: boolean;
  /** The flow has edits that are not saved to HA yet. */
  hasUnsavedChanges: boolean;
}>();

const emit = defineEmits<{
  startRename: [];
  rename: [name: string];
  cancelRename: [];
}>();

const { t } = useI18n();
/** Entries that use a device with a weak or silent battery get a mark (owner, dummy Stand 1). */
const battery = useBatteryStore();
const blueprints = useBlueprintsStore();
/**
 * Made from a blueprint: a small mark; the tooltip names it and, for an own one, the version it
 * runs on ("Aus Blueprint: Bad komplett · Version 2", dummy version 73 E3 b). The version shows
 * only here, not in the line below the name.
 */
const blueprintTitle = computed(() => {
  const row = blueprints.byUser.get(props.entry.entityId);
  if (!row) return null;
  const link = t("blueprints.link", { name: row.version?.name ?? row.name });
  return row.version
    ? `${link} · ${t("blueprints.versions.number", { number: row.version.number })}`
    : link;
});
</script>

<style scoped>
/* Only the name shortens; the marks after it (favorite, battery, blueprint, unsaved) always stay. */
.entry-list-row__name-text {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
}

.entry-list-row__battery {
  flex: none;
  color: var(--warn);
  font-size: var(--font-size-15);
}

.entry-list-row__blueprint {
  flex: none;
  color: var(--faint);
  font-size: var(--font-size-13);
}

.entry-list-row__unsaved {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-left: 4px;
  border-radius: 50%;
  background: var(--warn);
  vertical-align: middle;
}

.entry-list-row__star {
  color: var(--kind-automation);
  font-size: var(--font-size-13);
}
</style>
