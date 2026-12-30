<template>
  <ul class="rename-refs">
    <li v-for="row in rows" :key="row.entityId">
      <span>{{ row.name }}</span>
      <span class="rename-refs__counts">
        <small
          v-if="row.reference && !row.reference.isEditable && !row.reference.blueprint"
          class="rename-refs__manual"
        >
          {{ t(manualKey(row.reference.kind)) }}
        </small>
        <small v-else-if="row.reference?.isEditable">
          {{ t("renameId.places", { count: row.reference.count }, row.reference.count) }}
        </small>
        <!-- The blueprint file names the ID itself: HomeAce writes the flow's values, never that file -->
        <small v-if="row.reference?.blueprint" class="rename-refs__manual" data-rename-blueprint>
          {{
            t(
              "renameId.manualBlueprint",
              {
                count: row.reference.blueprint.count,
                name: t("blueprints.own.quoted", { name: row.reference.blueprint.name }),
              },
              row.reference.blueprint.count,
            )
          }}
        </small>
        <small v-if="row.draftCount" data-rename-draft>
          {{ t("renameId.draftPlaces", { count: row.draftCount }, row.draftCount) }}
        </small>
        <small v-if="running.has(row.entityId)" class="rename-refs__running" data-rename-running>
          <span class="mdi mdi-play-circle-outline" />{{ t("renameId.runningRow") }}
        </small>
      </span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useRunningRows } from "@/composables/checkup/useRunningRows";
import { FLOW_KINDS } from "@/constants/entries";
import type { EntityReference } from "@/services/renameService";
import { useEntriesStore } from "@/stores/entriesStore";

/**
 * The places in "Entity-ID ändern": what HA has saved (the backend's references) and, since 0.17.3
 * (Frage 3), unsaved edits that name the ID and get the new one with "Verweise" too.
 */
const props = defineProps<{
  /** Who names the ID; the flows HomeAce could not read are no rows (`RenameReferences`). */
  references: EntityReference[];
  /** How often unsaved edits name the ID, per entry (`useEntryDrafts.idCounts`). */
  draftCounts: Record<string, number>;
  /** The places get the new ID too: the flows among them are written, which ends their runs. */
  isRewriting?: boolean;
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();

/**
 * The automations and scripts HomeAce rewrites that are in a run right now: their rows say so before
 * the click (0.17.3, Fund 114). Nothing is asked while the places stay as they are.
 */
const running = useRunningRows(() =>
  props.isRewriting
    ? props.references
        .filter((item) => item.isEditable && FLOW_KINDS.includes(item.kind))
        .map((item) => item.entityId)
    : [],
);

/** Why HomeAce leaves a place to the user: by what names the ID. */
function manualKey(kind: string): string {
  if (kind === "scene" || kind === "group") return "renameId.manualScene";
  return kind === "template" ? "renameId.manualTemplate" : "renameId.manual";
}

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
  font-size: var(--font-size-13);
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

/* The running line of the check-up rows */
.rename-refs__running {
  display: flex;
  gap: 6px;
  align-items: center;
  color: var(--warn);
}
</style>
