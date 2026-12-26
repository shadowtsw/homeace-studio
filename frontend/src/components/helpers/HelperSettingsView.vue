<template>
  <section class="helper-settings-view">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isEditable && isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="!isEditable" class="helper-settings-view__later">
      <span class="mdi mdi-clock-outline" /> {{ t("helperSettings.later") }}
    </p>

    <p v-else-if="isLoading" class="helper-settings-view__state">
      {{ t("helperSettings.loading") }}
    </p>

    <p v-else-if="hasError || !type || !draft" class="helper-settings-view__state">
      {{ t("helperSettings.error") }}
      <button class="btn" type="button" @click="load">{{ t("errors.retry") }}</button>
    </p>

    <template v-else>
      <small v-if="isTechnicalDetailsVisible" class="helper-settings-view__tech mono">
        {{ type }}/update
      </small>

      <!-- Sections like "Eigenschaften" (heading, card), named after what the fields are -->
      <HelperSettingsFields
        ref="fieldsView"
        v-model="draft"
        :type="type"
        :invalid-fields="invalidFields"
        :missing-fields="missingFields"
        :time-zone="timeZone"
        has-sections
      />

      <p v-if="problem" class="helper-settings-view__problem" role="alert">
        <span class="mdi mdi-alert-circle-outline" />
        {{ t(`helperSettings.problems.${problem.message}`) }}
      </p>
    </template>

    <Teleport defer to="#entry-detail-footer">
      <SaveFooter
        v-if="isDirty"
        :is-saving="isSaving"
        :blocked-by="problem ? t('helperSettings.fixFirst') : null"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        :note="hasRemoteChange ? t('save.remoteChanged') : null"
        @save="save"
        @discard="discard"
      />
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch, toRaw, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { HelperSettings, HelperType } from "@/constants/helpers";
import { isChangedInHa } from "@/services/api";
import { fetchHelperSettings, saveHelperSettings } from "@/services/helpersService";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { isSameData } from "@/utils/drafts";
import { hasEditableSettings } from "@/utils/entries/entryActions";
import {
  helperSettingsProblem,
  isSettingEmpty,
  REQUIRED_HELPER_SETTINGS,
} from "@/utils/helperSettings";

import SaveFooter from "@/components/common/SaveFooter.vue";

import HelperSettingsFields from "./HelperSettingsFields.vue";

const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const toasts = useToastStore();
const messages = useMessagesStore();
const drafts = useDraftsStore();
const loadOrder = useLoadOrderStore();

const type = ref<HelperType | null>(null);
/** A schedule: HA's time zone, for "now" in the week editor. */
const timeZone = ref<string | null>(null);
/** The settings as HA has them, and the user's edited copy. */
const saved = ref<HelperSettings | null>(null);
const draft = ref<HelperSettings | null>(null);
const isLoading = ref(false);
const hasError = ref(false);
const isSaving = ref(false);
/** The helper the shown settings belong to; null while another one loads. */
const loadedId = ref<string | null>(null);

/** Template and group helpers are config entries in HA; they come later. */
const isEditable = computed(() => hasEditableSettings(props.entry));
const isDirty = computed(
  () => JSON.stringify(draft.value) !== JSON.stringify(saved.value) && draft.value !== null,
);
/** HA has other settings than when the edits started. */
const hasRemoteChange = computed(() => {
  const kept = loadedId.value ? drafts.helpers[loadedId.value] : undefined;

  return kept !== undefined && !isSameData(kept.base, saved.value);
});
const fieldsView = useTemplateRef("fieldsView");
/** Min and max of a number, the options of a selection: "*", and marked on a click on save. */
const required = useRequiredFields(() => {
  const settings = draft.value;
  const keys = type.value ? (REQUIRED_HELPER_SETTINGS[type.value] ?? []) : [];

  return keys.map((key) => ({
    key,
    label: t(`helper.fields.${key}`),
    isEmpty: settings ? isSettingEmpty(settings, key) : false,
    focusTarget: () => fieldsView.value?.inputFor(key),
  }));
});
const missingFields = computed(() =>
  (type.value ? (REQUIRED_HELPER_SETTINGS[type.value] ?? []) : []).filter(required.isMarked),
);
/** A wrong value; empty required fields are not a problem but "Noch offen". */
const problem = computed(() =>
  type.value && draft.value && required.isComplete.value
    ? helperSettingsProblem({ type: type.value, settings: draft.value })
    : null,
);
const invalidFields = computed(() => problem.value?.fields ?? []);

async function load(): Promise<void> {
  if (!isEditable.value) return;

  const entityId = props.entry.entityId;
  isLoading.value = true;
  hasError.value = false;

  try {
    // Waits for a save of this helper that still runs: HA has the old settings until it ends
    const view = await loadOrder.load({ entityId, fetch: () => fetchHelperSettings(entityId) });
    // Another entry may have been opened meanwhile.
    if (entityId !== props.entry.entityId) return;
    type.value = view.type;
    timeZone.value = view.timeZone ?? null;
    saved.value = view.settings;
    // Edits made before switching to another tab or entry come back.
    draft.value = structuredClone(toRaw(drafts.helpers[entityId]?.value) ?? view.settings);
    loadedId.value = entityId;
  } catch {
    if (entityId === props.entry.entityId) hasError.value = true;
  } finally {
    if (entityId === props.entry.entityId) isLoading.value = false;
  }
}

async function save(): Promise<void> {
  if (!draft.value || !required.check() || problem.value) return;

  const { entityId, name } = props.entry;
  isSaving.value = true;
  const sending = drafts.sendHelper(entityId);

  try {
    const settings = structuredClone(toRaw(draft.value));
    // What the form shows as HA's; after the footer's note the user saves over it on purpose
    const base = saved.value ?? undefined;
    const view = await loadOrder.save({
      entityId,
      send: () => saveHelperSettings({ entityId, settings, base }),
    });
    const isEditedOn = sending.saved(view.settings);
    toasts.show({ text: t("helperSettings.saved", { name }) });
    // Another entry opened meanwhile shows its own settings, never this answer
    if (entityId !== props.entry.entityId) return;
    saved.value = view.settings;
    if (!isEditedOn) draft.value = structuredClone(view.settings);
  } catch (error) {
    sending.failed();
    if (isChangedInHa(error)) {
      await showChangeInHa({ entityId, error });
      return;
    }
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isSaving.value = false;
  }
}

/**
 * Someone changed the helper in HA since the form loaded it, and nothing was saved: HA's settings
 * become the saved ones, the edits stay, and the footer says so (`hasRemoteChange`) instead of a
 * toast; saving again overwrites them. Without HA's settings the refusal's own text says it
 * (0.17.0, Session 27).
 */
async function showChangeInHa({ entityId, error }: { entityId: string; error: unknown }) {
  try {
    const view = await loadOrder.load({ entityId, fetch: () => fetchHelperSettings(entityId) });
    if (entityId === props.entry.entityId) saved.value = view.settings;
  } catch {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

function discard(): void {
  // toRaw: Vue wraps refs in proxies, which structuredClone cannot copy.
  draft.value = structuredClone(toRaw(saved.value));
  required.reset();
}

// Every edit goes into the drafts store, so it survives switching tabs and entries.
watch(
  draft,
  (value) => {
    if (loadedId.value && saved.value && value)
      drafts.keepHelper({ entityId: loadedId.value, saved: saved.value, value });
  },
  { deep: true },
);

watch(
  () => props.entry.entityId,
  () => {
    loadedId.value = null;
    required.reset();
    type.value = null;
    saved.value = null;
    draft.value = null;
    void load();
  },
  { immediate: true },
);
</script>

<style scoped>
.helper-settings-view {
  position: relative;
  display: grid;
  gap: 24px;
}

.helper-settings-view__tech {
  margin-bottom: -14px;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 500;
}

.helper-settings-view__problem {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--err-soft);
  color: var(--err);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.helper-settings-view__later,
.helper-settings-view__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}
</style>
