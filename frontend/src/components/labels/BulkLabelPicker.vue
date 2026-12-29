<template>
  <LabelPicker
    :field="field"
    :labels="lookups.labels"
    :checked-ids="bulkLabels.all"
    :partial-ids="bulkLabels.some"
    :counts="labelActions.counts.value"
    :is-busy="labelActions.isBusy.value"
    :add-blocked-by="addBlockedBy"
    @toggle="(labelId) => labelActions.toggleOnEntries({ labelId, refs: meant.refsOf(entityIds) })"
    @create="createBulkLabel"
    @update="(labelId, fields) => void labelActions.update({ labelId, fields })"
    @delete="deleteBulkLabel"
    @close="emit('close')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";

import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useMeantIds } from "@/composables/actions/useMeantIds";
import { useLabelLimit } from "@/composables/labels/useLabelLimit";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Label } from "@/types/entry";

import LabelPicker from "./LabelPicker.vue";

/** The label picker for several entries: the ticked rows at the bulk bar, or a context menu's rows. */
const props = defineProps<{
  /** The bulk bar (or row) the picker opens at. */
  field: HTMLElement;
  entityIds: string[];
  /** See `LabelPickerRows`. */
  isTicked: boolean;
}>();

const emit = defineEmits<{
  close: [];
}>();

const entriesStore = useEntriesStore();
const lookups = useLookupsStore();
const labelActions = useLabelActions();

/** Labels on every ticked entry (ticked in the picker) and on some of them (a dash). */
const bulkLabels = computed(() => {
  const wanted = new Set(props.entityIds);
  const ticked = entriesStore.entries.filter((entry) => wanted.has(entry.entityId));
  const countOf = new Map<string, number>();
  for (const entry of ticked)
    for (const label of entry.labels)
      countOf.set(label.labelId, (countOf.get(label.labelId) ?? 0) + 1);
  const all = [...countOf].filter(([, count]) => count === ticked.length).map(([id]) => id);
  const some = [...countOf].filter(([, count]) => count < ticked.length).map(([id]) => id);

  return { all, some };
});

const labelLimit = useLabelLimit();
const meant = useMeantIds();
if (!props.isTicked) meant.open([...props.entityIds]);

/** A label cannot go to all of them while one that lacks it has 50 already; taking away works. */
function addBlockedBy(labelId: string | null): string | null {
  const wanted = new Set(props.entityIds);
  const labelIdsOf = entriesStore.entries
    .filter((entry) => wanted.has(entry.entityId))
    .map((entry) => entry.labels.map((label) => label.labelId));
  return labelLimit.blockedForAny({ labelId, labelIdsOf });
}

/** A new label goes to every ticked entry at once. */
async function createBulkLabel(name: string): Promise<void> {
  const label = await labelActions.create(name);
  if (label)
    await labelActions.toggleOnEntries({
      labelId: label.labelId,
      refs: meant.refsOf(props.entityIds),
    });
}

function deleteBulkLabel(label: Label): void {
  emit("close");
  void labelActions.startDelete(label);
}
</script>
