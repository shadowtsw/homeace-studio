<template>
  <section class="template-settings-view">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="isLoading" class="template-settings-view__state">{{ t("helperSettings.loading") }}</p>

    <p v-else-if="hasError || !view" class="template-settings-view__state">
      {{ t("helperSettings.error") }}
      <button class="btn" type="button" @click="load">{{ t("errors.retry") }}</button>
    </p>

    <template v-else>
      <!-- Like "Art der Gruppe": the kind HA fixed, and the device as HA has it -->
      <section class="template-settings-view__section">
        <h3 class="template-settings-view__title">
          {{ t("templateHelper.kind") }}
          <small v-if="isTechnicalDetailsVisible" class="mono">template · options flow</small>
        </h3>
        <div class="template-settings-view__card" data-template-kind>
          <span class="template-settings-view__kind-value">
            <span class="mdi" :class="DOMAIN_ICON[view.kind] ?? TEMPLATE_ICON" />
            {{ kindName }}
          </span>
          <small>{{ t("templateHelper.kindFixed") }}</small>
          <span class="template-settings-view__device" data-template-device>
            {{ words.field("device_id", t("templateHelper.device")) }}:
            {{ view.device?.name ?? t("templateHelper.noDevice") }}
          </span>
        </div>
      </section>

      <TemplateFields
        v-if="draft && editableKind"
        v-model="draft"
        :kind="editableKind"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :locked-settings="view.lockedSettings"
        is-problem-shown
      />

      <!-- The other kinds: read here, changed in HA; each formula with what it gives now -->
      <template v-else>
        <p class="template-settings-view__note" role="status" data-template-only-in-ha>
          <span class="mdi mdi-information-outline" />
          {{ t("templateHelper.onlyInHa") }}
        </p>
        <FormSection v-if="view.templates.length > 0" :title="t('templateHelper.templates')">
          <div
            v-for="stored in view.templates"
            :key="stored.field"
            class="template-settings-view__formula"
            :data-template-stored="stored.field"
          >
            <span class="field-label">{{ words.field(stored.field, stored.field) }}</span>
            <pre class="template-settings-view__code mono">{{ stored.template }}</pre>
            <FormulaResult :template="stored.template" :can-replace="false" />
          </div>
        </FormSection>
      </template>
    </template>

    <Teleport defer to="#entry-detail-footer">
      <SaveFooter
        v-if="isDirty"
        :is-saving="isSaving"
        :blocked-by="problem ? t('helperSettings.fixFirst') : null"
        :note="hasRemoteChange ? t('save.remoteChanged') : null"
        @save="save"
        @discard="discard"
      />
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, toRaw, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormSection from "@/components/common/FormSection.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import FormulaResult from "@/components/flow/FormulaResult.vue";
import { useTemplateWords } from "@/composables/templates/useTemplateWords";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import {
  isEditableTemplateKind,
  TEMPLATE_ICON,
  type TemplateSettings,
} from "@/constants/templateHelpers";
import { isChangedInHa } from "@/services/api";
import { fetchTemplate, saveTemplate, type TemplateView } from "@/services/templateHelpersService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { plainCopy } from "@/utils/plainCopy";
import { templateProblem } from "@/utils/templates/templateSettings";

import TemplateFields from "./TemplateFields.vue";

/**
 * The "Einstellungen" tab of a template helper (0.17 K4). Sensor and binary sensor: "Zustand" and
 * "Darstellung", saved with "In HA speichern". The other kinds: read here with each formula's
 * result now, changed in HA ("In HA bearbeiten" opens HA's list of helpers).
 */
const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const toasts = useToastStore();
const messages = useMessagesStore();
const drafts = useDraftsStore();
const loadOrder = useLoadOrderStore();
const words = useTemplateWords();

/** The helper as HA has it, and the user's edited copy (editable kinds only). */
const view = ref<TemplateView | null>(null);
const draft = ref<TemplateSettings | null>(null);
const isLoading = ref(false);
const hasError = ref(false);
const isSaving = ref(false);
/** The helper the shown settings belong to; null while another one loads. */
const loadedId = ref<string | null>(null);

const editableKind = computed(() => {
  const kind = view.value?.kind;
  return view.value?.isEditable && kind && isEditableTemplateKind(kind) ? kind : null;
});
const kindName = computed(() => {
  const kind = view.value?.kind ?? "";
  const fallback = isEditableTemplateKind(kind) ? t(`templateHelper.kinds.${kind}`) : kind;
  return words.words.value?.kinds[kind] ?? fallback;
});
const same = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second);
const isDirty = computed(
  () => draft.value !== null && view.value !== null && !same(draft.value, view.value.settings),
);
/** HA has other settings than when the edits started. */
const hasRemoteChange = computed(() => {
  const kept = loadedId.value ? drafts.templates[loadedId.value] : undefined;
  if (!kept || !view.value) return false;

  return !same(kept.base, view.value.settings);
});
/** A formula, unit or state class HA would refuse; named at once, like a helper's settings. */
const problem = computed(() =>
  draft.value && editableKind.value
    ? templateProblem({ kind: editableKind.value, settings: draft.value })
    : null,
);

async function load(): Promise<void> {
  const entityId = props.entry.entityId;
  isLoading.value = true;
  hasError.value = false;

  try {
    // An answer asked before a save of this helper ended asks again: it may carry the old settings
    const loaded = await loadOrder.load({ entityId, fetch: () => fetchTemplate(entityId) });
    // Another entry may have been opened meanwhile.
    if (entityId !== props.entry.entityId) return;
    view.value = loaded;
    // Edits made before switching to another tab or entry come back.
    const kept = drafts.templates[entityId]?.value;
    draft.value = loaded.settings ? plainCopy(toRaw(kept) ?? loaded.settings) : null;
    loadedId.value = entityId;
  } catch {
    if (entityId === props.entry.entityId) hasError.value = true;
  } finally {
    if (entityId === props.entry.entityId) isLoading.value = false;
  }
}

async function save(): Promise<void> {
  if (!draft.value || problem.value) return;

  const { entityId, name } = props.entry;
  isSaving.value = true;

  try {
    const settings = draft.value;
    // What the form shows as HA's; after the footer's note the user saves over it on purpose
    const base = view.value?.settings ?? undefined;
    const saved = await loadOrder.save({
      entityId,
      send: () => saveTemplate({ entityId, settings, base }),
    });
    drafts.dropTemplate(entityId);
    toasts.show({ text: t("helperSettings.saved", { name }) });
    // Saving takes a moment: another helper opened meanwhile never shows this one's answer
    if (entityId !== props.entry.entityId) return;
    view.value = saved;
    draft.value = saved.settings ? plainCopy(saved.settings) : null;
  } catch (error) {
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
    const loaded = await loadOrder.load({ entityId, fetch: () => fetchTemplate(entityId) });
    if (entityId === props.entry.entityId) view.value = loaded;
  } catch {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

function discard(): void {
  if (!view.value?.settings) return;
  draft.value = plainCopy(view.value.settings);
}

// Every edit goes into the drafts store, so it survives switching tabs and entries.
watch(
  draft,
  (value) => {
    const saved = view.value?.settings;
    if (loadedId.value && saved && value)
      drafts.keepTemplate({ entityId: loadedId.value, saved, value });
  },
  { deep: true },
);

watch(
  () => props.entry.entityId,
  () => {
    loadedId.value = null;
    view.value = null;
    draft.value = null;
    void load();
  },
  { immediate: true },
);
</script>

<style scoped>
.template-settings-view {
  position: relative;
  display: grid;
  gap: 24px;
}

.template-settings-view__section {
  display: grid;
  gap: 10px;
}

/* Like the headings of "Eigenschaften" (EntryProperties) and "Art der Gruppe" */
.template-settings-view__title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font: 700 15px/1.2 var(--font-display);
}

.template-settings-view__title small {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 500;
}

.template-settings-view__card {
  display: grid;
  gap: 5px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.template-settings-view__kind-value {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
}

.template-settings-view__kind-value .mdi {
  color: var(--kind-helper);
  font-size: 18px;
}

.template-settings-view__card small,
.template-settings-view__device {
  color: var(--faint);
  font-size: 12px;
}

.template-settings-view__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.template-settings-view__formula {
  display: grid;
  grid-column: 1 / -1;
  gap: 6px;
  min-width: 0;
}

.template-settings-view__code {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--sunken);
  font-size: 12.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.template-settings-view__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}
</style>
