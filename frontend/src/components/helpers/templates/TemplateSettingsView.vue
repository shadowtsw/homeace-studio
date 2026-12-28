<template>
  <section class="template-settings-view">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="isLoading" class="template-settings-view__state">{{ t("helperSettings.loading") }}</p>

    <p v-else-if="hasError || !view" class="template-settings-view__state">
      {{ t("helperSettings.error") }}
      <button class="btn" type="button" @click="load()">{{ t("errors.retry") }}</button>
    </p>

    <template v-else>
      <!-- Wide like a group's settings: the kind left, the fields right (docs/ui/layout.md →
           "Wide screens") -->
      <CardColumns>
        <template #start>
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
        </template>

        <template #end>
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
      </CardColumns>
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
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import FormSection from "@/components/common/FormSection.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import FormulaResult from "@/components/flow/FormulaResult.vue";
import { useTemplateSettings } from "@/composables/templates/useTemplateSettings";
import { useTemplateWords } from "@/composables/templates/useTemplateWords";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import { isEditableTemplateKind, TEMPLATE_ICON } from "@/constants/templateHelpers";
import type { Entry } from "@/types/entry";

import TemplateFields from "./TemplateFields.vue";

/**
 * The "Einstellungen" tab of a template helper (0.17 K4). Sensor and binary sensor: "Zustand" and
 * "Darstellung", saved with "In HA speichern". The other kinds: read here with each formula's
 * result now, changed in HA ("In HA bearbeiten" opens HA's list of helpers). Loading and saving:
 * `useTemplateSettings`.
 */
const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const words = useTemplateWords();
const {
  view,
  draft,
  isLoading,
  hasError,
  isSaving,
  editableKind,
  isDirty,
  hasRemoteChange,
  problem,
  load,
  save,
  discard,
} = useTemplateSettings({ entry: toRef(props, "entry") });

const kindName = computed(() => {
  const kind = view.value?.kind ?? "";
  const fallback = isEditableTemplateKind(kind) ? t(`templateHelper.kinds.${kind}`) : kind;
  return words.words.value?.kinds[kind] ?? fallback;
});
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
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.template-settings-view__title small {
  color: var(--faint);
  font-size: var(--font-size-11-5);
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
  font-size: var(--font-size-18);
}

.template-settings-view__card small,
.template-settings-view__device {
  color: var(--faint);
  font-size: var(--font-size-12);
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
  font-size: var(--font-size-12-5);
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
  font-size: var(--font-size-12-5);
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
  font-size: var(--font-size-13);
  line-height: 1.45;
}
</style>
