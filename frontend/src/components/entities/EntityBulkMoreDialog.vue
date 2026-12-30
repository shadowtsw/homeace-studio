<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('entity.bulkMore.title', { count: entities.length }, entities.length)"
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <div class="bulk-more">
      <div class="bulk-more__field">
        <label class="field-label" :for="ids.icon">{{ t("detail.icon") }}</label>
        <SelectField :id="ids.icon" v-model="iconMode" :options="iconOptions" :disabled="isBusy" />
        <IconField
          v-if="iconMode === 'own'"
          v-model="icon"
          :fallback="FALLBACK_DOMAIN_ICON"
          :label="t('detail.icon')"
          :is-disabled="isBusy"
        />
      </div>

      <div class="bulk-more__field">
        <label class="field-label" :for="ids.favorite">{{ t("detail.favorite") }}</label>
        <SelectField
          :id="ids.favorite"
          v-model="favorite"
          :options="switchOptions('favoriteOn', 'favoriteOff')"
          :disabled="isBusy"
        />
      </div>

      <div class="bulk-more__field">
        <label class="field-label" :for="ids.hidden">{{ t("visibility.hidden") }}</label>
        <SelectField
          :id="ids.hidden"
          v-model="hidden"
          :options="switchOptions('hide', 'show')"
          :disabled="isBusy"
        />
      </div>

      <div class="bulk-more__field">
        <label class="field-label" :for="ids.enabled">{{ t("visibility.enabled") }}</label>
        <SelectField
          :id="ids.enabled"
          v-model="enabled"
          :options="switchOptions('enable', 'disable')"
          :disabled="isBusy"
        />
        <small v-if="enabled === OFF" class="bulk-more__warn">
          {{ t("entity.bulkMore.disableWarning") }}
        </small>
        <small v-else-if="enabled === ON">{{ t("entity.bulkMore.enableNote") }}</small>
      </div>

      <span class="field-label bulk-more__gap">{{ t("entity.display.title") }}</span>
      <div v-if="classChoices.length > 0" class="bulk-more__field">
        <label class="field-label" :for="ids.deviceClass">{{ t("entity.display.showAs") }}</label>
        <SelectField
          :id="ids.deviceClass"
          v-model="deviceClass"
          :options="classOptions"
          :disabled="isBusy"
        />
      </div>
      <p v-else class="bulk-more__note">
        {{ t("entity.bulkMore.displayOnlySame", { kinds: kindsText }) }}
      </p>

      <div class="bulk-more__field">
        <label class="field-label" :for="ids.note">{{ t("entity.bulkMore.note") }}</label>
        <SelectField :id="ids.note" v-model="noteMode" :options="noteOptions" :disabled="isBusy" />
        <textarea
          v-if="noteMode === 'set'"
          v-model="note"
          class="field-input bulk-more__text"
          rows="3"
          maxlength="2000"
          :aria-label="t('entity.bulkMore.note')"
          :disabled="isBusy"
        />
      </div>

      <p class="bulk-more__note">{{ t("entity.bulkMore.onlySingle") }}</p>
    </div>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || !hasChanges"
        :aria-busy="isBusy"
      >
        {{ t("entity.bulkMore.confirm", { count: entities.length }, entities.length) }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import SelectField from "@/components/common/SelectField.vue";
import IconField from "@/components/iconpicker/IconField.vue";
import { FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { fetchEntityProperties } from "@/services/entitiesService";
import type { EntityOption } from "@/types/editor";
import type { BulkEntityChanges } from "@/types/entity";
import { deviceClassLabel } from "@/utils/entities/entityDisplay";

/**
 * "Weitere …" for ticked plain entities: everything else one entity can change, each starting at
 * "Nicht ändern". Name, entity ID, aliases, unit and decimal places stay single (they differ per
 * entity); folder, area and labels have their own buttons in the bar.
 */
const props = defineProps<{
  entities: readonly EntityOption[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [changes: BulkEntityChanges];
}>();

const { t, te } = useI18n();
const ids = {
  icon: useId(),
  favorite: useId(),
  hidden: useId(),
  enabled: useId(),
  deviceClass: useId(),
  note: useId(),
};

const KEEP = "keep";
const ON = "on";
const OFF = "off";
type Switch = typeof KEEP | typeof ON | typeof OFF;

const iconMode = ref<"keep" | "standard" | "own">(KEEP);
const icon = ref("");
const favorite = ref<Switch>(KEEP);
const hidden = ref<Switch>(KEEP);
const enabled = ref<Switch>(KEEP);
/** KEEP, "" for HA's default, or a device class. */
const deviceClass = ref<string>(KEEP);
const noteMode = ref<"keep" | "set" | "clear">(KEEP);
const note = ref("");

const keepOption = computed(() => ({ value: KEEP, label: t("entity.bulkMore.keep") }));
const iconOptions = computed(() => [
  keepOption.value,
  { value: "standard" as const, label: t("entity.display.standard") },
  { value: "own" as const, label: t("entity.bulkMore.ownIcon") },
]);
const noteOptions = computed(() => [
  keepOption.value,
  { value: "set" as const, label: t("entity.bulkMore.noteSet") },
  { value: "clear" as const, label: t("entity.bulkMore.noteClear") },
]);

function switchOptions(on: string, off: string) {
  return [
    keepOption.value,
    { value: ON, label: t(`entity.bulkMore.${on}`) },
    { value: OFF, label: t(`entity.bulkMore.${off}`) },
  ] as { value: Switch; label: string }[];
}

// ---- "Anzeigen als": only when all are of one kind and show as the same ---------------------

const domains = computed(() => [...new Set(props.entities.map((entity) => entity.domain))]);
const classChoices = ref<string[]>([]);

watch(
  () => props.entities,
  async (entities) => {
    classChoices.value = [];
    const first = entities[0];
    const isSame =
      first !== undefined &&
      first.deviceClass !== null &&
      entities.every(
        (entity) => entity.domain === first.domain && entity.deviceClass === first.deviceClass,
      );
    if (!isSame) return;
    try {
      // The choices depend on HA's group of its device class; the first one stands for all
      const properties = await fetchEntityProperties(first.entityId);
      classChoices.value = properties.display.deviceClassChoices;
    } catch (error) {
      console.error("Loading the display choices failed", error);
    }
  },
  { immediate: true },
);

const classOptions = computed(() => [
  keepOption.value,
  { value: "", label: t("entity.display.standard") },
  ...classChoices.value.map((choice) => ({
    value: choice,
    label: deviceClassLabel({ t, deviceClass: choice }),
  })),
]);

/** "2 Licht, 1 Messwert". */
const kindsText = computed(() =>
  domains.value
    .map((domain) => {
      const count = props.entities.filter((entity) => entity.domain === domain).length;
      const key = `picker.kinds.${domain}`;
      return `${count} ${te(key) ? t(key) : domain}`;
    })
    .join(", "),
);

// ---- the change ---------------------------------------------------------------------------

const changes = computed((): BulkEntityChanges => {
  const result: BulkEntityChanges = {};
  if (iconMode.value === "standard") result.icon = null;
  if (iconMode.value === "own" && icon.value.trim()) result.icon = icon.value.trim();
  if (favorite.value !== KEEP) result.isFavorite = favorite.value === ON;
  if (hidden.value !== KEEP) result.isHidden = hidden.value === ON;
  if (enabled.value !== KEEP) result.isDisabled = enabled.value === OFF;
  if (deviceClass.value !== KEEP) result.deviceClass = deviceClass.value || null;
  if (noteMode.value === "clear") result.note = null;
  if (noteMode.value === "set" && note.value.trim()) result.note = note.value.trim();
  return result;
});
const hasChanges = computed(() => Object.keys(changes.value).length > 0);

function submit(): void {
  if (props.isBusy || !hasChanges.value) return;
  emit("confirm", changes.value);
}
</script>

<style scoped>
.bulk-more {
  display: grid;
  align-content: start;
  gap: 14px;
}

.bulk-more__field {
  display: grid;
  gap: 5px;
}

.bulk-more__field small {
  color: var(--faint);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.bulk-more__field .bulk-more__warn {
  color: var(--warn);
}

.bulk-more__gap {
  margin: 4px 0 -8px;
}

.bulk-more__note {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.45;
}

.bulk-more__text {
  min-height: 70px;
  resize: vertical;
}
</style>
