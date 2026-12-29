<template>
  <LabelPicker
    :field="field"
    :labels="lookups.labels"
    :checked-ids="bulkLabels.all"
    :partial-ids="bulkLabels.some"
    :counts="labelActions.counts.value"
    :is-busy="labelActions.isBusy.value || entityActions.isBusy.value"
    :add-blocked-by="addBlockedBy"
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
import { useMeantIds } from "@/composables/actions/useMeantIds";
import { useKnownEntries } from "@/composables/detailTabs/useKnownEntries";
import { useLabelLimit } from "@/composables/labels/useLabelLimit";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Label } from "@/types/entry";

import LabelPicker from "./LabelPicker.vue";

/**
 * The label picker for ticked plain entities, opened at their bulk bar. It works like the one for
 * entries: a label all of them have is ticked, one some have shows a dash; a click gives it to all
 * of them or, when all have it, takes it from all. Other labels stay.
 */
const props = defineProps<{
  field: HTMLElement;
  /** The ticked entities, or the one of a context menu. */
  entityIds: string[];
  /** See `LabelPickerRows`. */
  isTicked: boolean;
  entityActions: ReturnType<typeof useEntityActions>;
}>();

const emit = defineEmits<{
  close: [];
}>();

const lookups = useLookupsStore();
const labelActions = useLabelActions();

const ticked = computed(() =>
  [...lookups.entities, ...lookups.disabledEntities].filter((entity) =>
    props.entityIds.includes(entity.entityId),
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

const labelLimit = useLabelLimit();
const meant = useMeantIds(useKnownEntries().entityOf);
if (!props.isTicked) meant.open([...props.entityIds]);

/** A label cannot go to all of them while one that lacks it has 50 already; taking away works. */
function addBlockedBy(labelId: string | null): string | null {
  const labelIdsOf = ticked.value.map((entity) => entity.labelIds);
  return labelLimit.blockedForAny({ labelId, labelIdsOf });
}

async function toggle(labelId: string): Promise<void> {
  const hasAll = bulkLabels.value.all.includes(labelId);
  await props.entityActions.applyTo({
    entities: meant.refsOf(props.entityIds),
    changes: hasAll ? { removeLabelIds: [labelId] } : { addLabelIds: [labelId] },
  });
}

/** A new label goes to every ticked entity at once. */
async function createBulkLabel(name: string): Promise<void> {
  const label = await labelActions.create(name);
  if (label)
    await props.entityActions.applyTo({
      entities: meant.refsOf(props.entityIds),
      changes: { addLabelIds: [label.labelId] },
    });
}

function deleteBulkLabel(label: Label): void {
  emit("close");
  void labelActions.startDelete(label);
}
</script>
