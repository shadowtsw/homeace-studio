<template>
  <p v-if="references === null" class="rename__muted">{{ t("renameId.loading") }}</p>
  <template v-else>
    <!-- Not "none": nobody knows. The rename searches again and rewrites what it finds -->
    <p v-if="hasFailed" class="rename__muted" data-rename-search-failed>
      {{ t("renameId.searchFailed") }}
    </p>
    <p v-else-if="isEmpty" class="rename__muted">{{ t("renameId.none") }}</p>
    <template v-if="!isEmpty">
      <label v-if="editable.length > 0 || hasDrafts" class="rename__check">
        <input v-model="withReferences" type="checkbox" :disabled="isBusy" />
        {{
          editable.length > 0
            ? t(
                "renameId.withReferences",
                { count: editablePlaces, where: editableWhere },
                editablePlaces,
              )
            : t("renameId.withDrafts")
        }}
      </label>
      <RenameReferenceList
        :references="read"
        :draft-counts="draftCounts"
        :is-rewriting="withReferences"
      />
    </template>
    <!-- One line for all of them, as under every list of users (owner 23.12.), not a row each -->
    <UnreadFlowsHint :unread="unread" />
  </template>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UnreadFlowsHint from "@/components/dependencies/UnreadFlowsHint.vue";
import type { UnreadFlow } from "@/services/dependenciesService";
import type { EntityReference } from "@/services/renameService";

import RenameReferenceList from "./RenameReferenceList.vue";

/**
 * What stands under "Verweise" in "Entity-ID ändern": who names the ID (saved in HA and in unsaved
 * edits), the box to rename there too, and in one line the disabled flows HomeAce could not read.
 * When the search failed it says that, and lists only the unsaved edits, which the page knows itself.
 */
const props = defineProps<{
  /** Null while they are searched. */
  references: EntityReference[] | null;
  /** The search failed (`references` is empty then): said instead of "nobody uses this ID". */
  hasFailed?: boolean;
  /** How often unsaved edits name the ID, per entry (`useEntryDrafts.idCounts`). */
  draftCounts: Record<string, number>;
  isBusy: boolean;
}>();
/** "… mit umbenennen": the places get the new ID too. */
const withReferences = defineModel<boolean>("withReferences", { required: true });

/** A group helper among the references (the backend's kind). */
const GROUP_KIND = "group";

const { t } = useI18n();

const hasDrafts = computed(() => Object.keys(props.draftCounts).length > 0);
/** Whether these name the ID is known; of the others nobody knows (`isUnread`, Fund 116). */
const read = computed(() => (props.references ?? []).filter((item) => !item.isUnread));
const unread = computed((): UnreadFlow[] =>
  (props.references ?? [])
    .filter((item) => item.isUnread)
    .map(({ entityId, name, isFailed }) => ({ entityId, name, ...(isFailed ? { isFailed } : {}) })),
);

/** Nothing to list: no flow that was read names the ID, and no unsaved edit does. */
const isEmpty = computed(() => read.value.length === 0 && !hasDrafts.value);

const editable = computed(() => read.value.filter((item) => item.isEditable));
/** "2 Abläufen und 1 Gruppe": groups are rewritten like flows, counted apart. */
const editableWhere = computed(() => {
  const groups = editable.value.filter((item) => item.kind === GROUP_KIND).length;
  const flows = editable.value.length - groups;
  const inFlows = t("renameId.inFlows", { count: flows }, flows);
  const inGroups = t("renameId.inGroups", { count: groups }, groups);
  if (flows && groups) return t("renameId.inBoth", { flows: inFlows, groups: inGroups });
  return groups ? inGroups : inFlows;
});
const editablePlaces = computed(() => editable.value.reduce((sum, item) => sum + item.count, 0));
</script>

<style scoped>
.rename__muted {
  margin: 0;
  color: var(--muted);
}

.rename__check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}
</style>
