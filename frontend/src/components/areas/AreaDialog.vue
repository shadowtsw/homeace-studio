<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="area ? t('areas.dialog.editTitle') : t('areas.dialog.newTitle')"
    @close="emit('cancel')"
    @submit="submit"
  >
    <p class="area-dialog__intro">
      {{ area ? t("areas.dialog.editIntro") : t("areas.dialog.newIntro") }}
    </p>
    <!-- The dialog is the card; a line is kept for the problem, so it never grows
         (docs/ui/layout.md → "Edit fields", "Dialog size") -->
    <FormSection is-flat>
      <FormField
        v-slot="{ field }"
        :label="t('areas.dialog.name')"
        is-required
        :problem="problem || undefined"
        is-problem-reserved
      >
        <input
          v-bind="field"
          ref="nameInput"
          v-model="name"
          :class="{ 'is-missing': required.isMarked('name') }"
          :aria-invalid="required.isMarked('name') || Boolean(problem) || undefined"
          class="field-input"
          :placeholder="t('areas.dialog.placeholder')"
          autocomplete="off"
          :disabled="isBusy"
          @input="guessIcon"
        />
      </FormField>

      <FormField :label="t('areas.dialog.icon')" is-group>
        <div class="area-dialog__icons" role="radiogroup" :aria-label="t('areas.dialog.icon')">
          <button
            v-for="option in AREA_ICONS"
            :key="option.icon"
            type="button"
            role="radio"
            :aria-checked="icon === option.icon"
            :class="{ 'area-dialog__icon--on': icon === option.icon }"
            @click="pickIcon(option.icon)"
          >
            <span class="mdi" :class="mdiIconClass(option.icon)" />
            <span>{{ t(`areas.icons.${option.label}`) }}</span>
          </button>
        </div>
      </FormField>
    </FormSection>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" />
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
      >
        {{ area ? t("common.save") : t("common.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { isPlainName } from "@/core/entries/plainName";
import type { Area } from "@/types/entry";
import { AREA_ICONS, DEFAULT_AREA_ICON, guessAreaIcon } from "@/utils/areas/areaIcons";
import { isSameTrimmed, mdiIconClass } from "@/utils/text";

/** Name and icon of a new or existing area. */
const props = defineProps<{
  /** null: a new area. */
  area: Area | null;
  /** Every area, to catch a name that is taken before HA does. */
  areas: readonly Area[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [name: string, icon: string | null];
}>();

const { t } = useI18n();
const nameInput = useTemplateRef("nameInput");

const name = ref(props.area?.name ?? "");
// Checked against the areas the user saw when the dialog opened, not against its own result:
// while a new area is saved it is already in `areas` and would flash "taken".
const areasAtOpen = [...props.areas];
const icon = ref(props.area?.icon ?? DEFAULT_AREA_ICON);
/** Once the user picked an icon, typing no longer changes it. */
const isIconPicked = ref(props.area !== null);

/** The name is required: "*", and marked on a click on the button while empty. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("areas.dialog.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => nameInput.value,
  },
]);

onMounted(() => nameInput.value?.focus());

const isTaken = computed(() => {
  const wanted = name.value.trim().toLocaleLowerCase();
  return areasAtOpen.some(
    (area) => area.areaId !== props.area?.areaId && area.name.toLocaleLowerCase() === wanted,
  );
});
/** A typed name HA would get with a control character; the old one stays as it is (not sent). */
const hasOddCharacters = computed(
  () => !isSameTrimmed(name.value, props.area?.name ?? "") && !isPlainName(name.value.trim()),
);
const problem = computed(() => {
  if (hasOddCharacters.value) return t("common.nameCharacters");
  return isTaken.value ? t("areas.dialog.taken", { name: name.value.trim() }) : "";
});
const canSave = computed(
  () => name.value.trim() !== "" && !isTaken.value && !hasOddCharacters.value,
);

function guessIcon(): void {
  if (!isIconPicked.value) icon.value = guessAreaIcon(name.value);
}

function pickIcon(value: string): void {
  icon.value = value;
  isIconPicked.value = true;
}

function submit(): void {
  if (props.isBusy || !required.check()) return;
  // The reason is already shown below the name.
  if (!canSave.value) {
    nameInput.value?.focus();
    return;
  }
  emit("confirm", name.value.trim(), icon.value);
}
</script>

<style scoped>
.area-dialog__intro {
  margin: 0;
  color: var(--muted);
}

.area-dialog__icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 6px;
}

.area-dialog__icons button {
  display: grid;
  place-items: center;
  gap: 3px;
  padding: 8px 4px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--muted);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-11-5);
}

.area-dialog__icons button .mdi {
  font-size: var(--font-size-20);
}

.area-dialog__icons button:hover {
  border-color: var(--line-strong);
}

.area-dialog__icons .area-dialog__icon--on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--fg);
  box-shadow: inset 0 0 0 1px var(--accent);
}
</style>
