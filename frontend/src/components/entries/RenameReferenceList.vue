<template>
  <ul class="rename-refs">
    <li v-for="row in rows" :key="row.entityId">
      <span>{{ row.name }}</span>
      <span class="rename-refs__counts">
        <small v-if="row.reference && !row.reference.isEditable" class="rename-refs__manual">
          {{
            t(
              row.reference.kind === "scene" || row.reference.kind === "group"
                ? "renameId.manualScene"
                : "renameId.manual",
            )
          }}
        </small>
        <small v-else-if="row.reference">
          {{ t("renameId.places", { count: row.reference.count }, row.reference.count) }}
        </small>
        <small v-if="row.draftCount" data-rename-draft>
          {{ t("renameId.draftPlaces", { count: row.draftCount }, row.draftCount) }}
        </small>
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { EntityReference } from "@/services/renameService";
import { useEntriesStore } from "@/stores/entriesStore";

/**
 * The places in "Entity-ID ändern": what HA has saved (the backend's references) and, since 0.17.3
 * (Frage 3), unsaved edits that name the ID and get the new one with "Verweise" too.
 */
const props = defineProps<{
  references: EntityReference[];
  /** How often unsaved edits name the ID, per entry (`useEntryDrafts.idCounts`). */
  draftCounts: Record<string, number>;
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();

type Row = { entityId: string; name: string; reference?: EntityReference; draftCount: number };

/** One row per entry: saved places and unsaved ones side by side, in the order of names. */
const rows = computed((): Row[] => {
  const nameOf = (entityId: string): string =>
    entriesStore.entries.find((entry) => entry.entityId === entityId)?.name ?? entityId;
  const saved = props.references.map((reference) => ({
    entityId: reference.entityId,
    name: reference.name,
    reference,
    draftCount: props.draftCounts[reference.entityId] ?? 0,
  }));
  const onlyUnsaved = Object.entries(props.draftCounts)
    .filter(([entityId]) => !props.references.some((item) => item.entityId === entityId))
    .map(([entityId, draftCount]) => ({ entityId, name: nameOf(entityId), draftCount }));

  return [...saved, ...onlyUnsaved].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
});
</script>

<style scoped>
.rename-refs {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.rename-refs li {
  display: flex;
  gap: 8px;
  font-size: 13px;
}

.rename-refs__counts {
  display: grid;
  justify-items: end;
  margin-left: auto;
  color: var(--muted);
  text-align: right;
}

.rename-refs__manual {
  color: var(--warn);
}
</style>
