<template>
  <!-- One size while the references load and the problem comes and goes (docs/ui/layout.md →
       "Dialog size"); the buttons stay at the bottom -->
  <DialogFrame
    :is-busy="isBusy"
    :title="t('renameId.title')"
    is-wide
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <p class="rename__intro">{{ t("renameId.intro", { name: entry.name }) }}</p>

    <FormField
      v-slot="{ field }"
      :label="t('renameId.label')"
      is-required
      :problem="problem || undefined"
      is-problem-reserved
    >
      <div class="rename__input">
        <span class="mono">{{ domain }}.</span>
        <input
          v-bind="field"
          ref="input"
          v-model="objectId"
          class="field-input mono"
          :class="{ 'is-missing': required.isMarked('objectId') }"
          :aria-invalid="required.isMarked('objectId') || Boolean(problem) || undefined"
          autocomplete="off"
          spellcheck="false"
          :disabled="isBusy"
        />
      </div>
    </FormField>

    <section class="rename__box">
      <h3><span class="mdi mdi-swap-horizontal" />{{ t("renameId.references") }}</h3>
      <RenameReferences
        v-model:with-references="withReferences"
        :references="references"
        :has-failed="hasSearchFailed"
        :draft-counts="draftCounts"
        :is-busy="isBusy"
      />
    </section>

    <section class="rename__box">
      <h3><span class="mdi mdi-information-outline" />{{ t("renameId.otherTitle") }}</h3>
      <ul class="rename__notes">
        <li>{{ t("renameId.history") }}</li>
        <li>{{ t("renameId.dashboards") }}</li>
      </ul>
    </section>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" :reason="searching.shown.value" />
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !canSave }"
        :disabled="isBusy"
        :aria-disabled="!canSave || undefined"
        :aria-busy="isBusy"
        :title="searching.reason.value ?? undefined"
      >
        {{ isBusy ? t("renameId.running") : t("renameId.confirm") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FormField from "@/components/common/FormField.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useHeldWhileBusy } from "@/composables/forms/useHeldWhileBusy";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { fetchReferences, type EntityReference } from "@/services/renameService";
import type { RenameTarget } from "@/types/entry";
import { domainOf, OBJECT_ID_PATTERN, objectIdOf } from "@/utils/entities/entityId";

import RenameReferences from "./RenameReferences.vue";

/** "Entity-ID ändern": the new ID, and which flows and group helpers are rewritten with it. */
const props = defineProps<{
  entry: RenameTarget;
  /** A suggested new ID ("Angleichen"); null starts from the current one. */
  preset: string | null;
  /** IDs HA already has, to say "gibt es schon" before HA does. */
  takenIds: ReadonlySet<string>;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [newEntityId: string, withReferences: boolean];
}>();

const { t } = useI18n();
const input = useTemplateRef("input");

const domain = domainOf(props.entry.entityId);
const objectId = ref(objectIdOf(props.preset ?? props.entry.entityId));
const withReferences = ref(true);
const references = ref<EntityReference[] | null>(null);
/** The search failed: nobody knows who names the ID, and the dialog says so instead of "none". */
const hasSearchFailed = ref(false);
/** Unsaved edits that name the ID get the new one too (Frage 3); named in the list before the click. */
const draftCounts = useEntryDrafts().idCounts(props.entry.entityId);

onMounted(async () => {
  input.value?.focus();
  try {
    references.value = await fetchReferences(props.entry.entityId);
  } catch (error) {
    console.error("Loading the references failed", error);
    references.value = [];
    hasSearchFailed.value = true;
  }
});

const newEntityId = computed(() => `${domain}.${objectId.value.trim()}`);

/** The new ID is required: "*", and marked on a click while empty. */
const required = useRequiredFields(() => [
  {
    key: "objectId",
    label: t("renameId.label"),
    isEmpty: objectId.value.trim() === "",
    focusTarget: () => input.value,
  },
]);

const liveProblem = computed(() => {
  const value = objectId.value.trim();
  // Empty is no problem but a required field (Noch offen).
  if (!value) return "";
  if (!OBJECT_ID_PATTERN.test(value)) return t("renameId.invalid");
  if (newEntityId.value !== props.entry.entityId && props.takenIds.has(newEntityId.value)) {
    return t("renameId.taken");
  }
  return "";
});
/** While the rename runs the verdict from the click stays: HA reports our own new ID before we close. */
const problem = useHeldWhileBusy({ live: () => liveProblem.value, isBusy: () => props.isBusy });
/**
 * Nothing is renamed before the dialog could say who names the ID: until then the button says why
 * it waits, as its tooltip and next to it on a click (`useBlockedReason`).
 */
const searching = useBlockedReason(() =>
  references.value === null ? t("renameId.searching") : null,
);
const canSave = computed(
  () =>
    required.isComplete.value &&
    !problem.value &&
    newEntityId.value !== props.entry.entityId &&
    !searching.isBlocked.value,
);

function submit(): void {
  if (props.isBusy || !required.check()) return;
  // A wrong or taken ID is already named below the field; an unchanged one needs nothing.
  if (!canSave.value) {
    searching.run(() => input.value?.focus());
    return;
  }
  emit("confirm", newEntityId.value, withReferences.value);
}
</script>

<style scoped>
.rename__intro {
  margin: 0 0 12px;
  color: var(--muted);
}

.rename__input {
  display: flex;
  align-items: center;
  gap: 6px;
}

.rename__input .field-input {
  flex: 1;
}

.rename__box {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.rename__box h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  font-size: var(--font-size-14);
}

.rename__notes {
  margin: 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.5;
}
</style>
