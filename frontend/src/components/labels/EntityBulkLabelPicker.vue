<template>
  <LabelPicker
    :field="field"
    :labels="lookups.labels"
    :checked-ids="bulkLabels.all"
    :partial-ids="bulkLabels.some"
    :counts="labelActions.counts.value"
    :is-busy="labelActions.isBusy.value || entityActions.isBusy.value"
    @toggle="toggle"
    @create="createBulkLabel"
    @update="(labelId, fields) => void labelActions.update({ labelId, fields })"
    @delete="deleteBulkLabel"
    @close="emit('close')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";

import type { useEntityActions } from "@/composables/actions/useEntityActions";
import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Label } from "@/types/entry";

import LabelPicker from "./LabelPicker.vue";

/**
 * The label picker for ticked plain entities, opened at their bulk bar. It works like the one for
 * entries: a label all of them have is ticked, one some have shows a dash; a click gives it to all
 * of them or, when all have it, takes it from all. Other labels stay.
 */
const props = defineProps<{
  field: HTMLElement;
  entityActions: ReturnType<typeof useEntityActions>;
}>();

const emit = defineEmits<{
  close: [];
}>();

const studio = useStudioStore();
const lookups = useLookupsStore();
const labelActions = useLabelActions();

const ticked = computed(() =>
  [...lookups.entities, ...lookups.disabledEntities].filter((entity) =>
    studio.checkedEntityIds.has(entity.entityId),
  ),
);

const bulkLabels = computed(() => {
  const countOf = new Map<string, number>();
  for (const entity of ticked.value)
    for (const labelId of entity.labelIds) countOf.set(labelId, (countOf.get(labelId) ?? 0) + 1);
  const total = ticked.value.length;
  const all = [...countOf].filter(([, count]) => count === total).map(([id]) => id);
  const some = [...countOf].filter(([, count]) => count < total).map(([id]) => id);

  return { all, some };
});

async function toggle(labelId: string): Promise<void> {
  const hasAll = bulkLabels.value.all.includes(labelId);
  await props.entityActions.applyMany({
    entityIds: [...studio.checkedEntityIds],
    changes: hasAll ? { removeLabelIds: [labelId] } : { addLabelIds: [labelId] },
  });
}

/** A new label goes to every ticked entity at once. */
async function createBulkLabel(name: string): Promise<void> {
  const label = await labelActions.create(name);
  if (label)
    await props.entityActions.applyMany({
      entityIds: [...studio.checkedEntityIds],
      changes: { addLabelIds: [label.labelId] },
    });
}

function deleteBulkLabel(label: Label): void {
  emit("close");
  void labelActions.startDelete(label);
}
</script>
