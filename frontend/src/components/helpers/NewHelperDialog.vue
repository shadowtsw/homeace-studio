<template>
  <DialogFrame :title="t('helper.title')" is-fixed-height @close="emit('cancel')" @submit="submit">
    <div class="new-helper__types" role="radiogroup" :aria-label="t('helper.type')">
      <button
        v-for="option in HELPER_TYPES"
        :key="option"
        type="button"
        role="radio"
        class="new-helper__type"
        :class="{ 'new-helper__type--active': !isGroup && type === option }"
        :aria-checked="!isGroup && type === option"
        @click="selectType(option)"
      >
        <span class="mdi" :class="HELPER_TYPE_ICON[option]" />
        <span>{{ t(`helper.types.${option}`) }}</span>
      </button>
      <button
        type="button"
        role="radio"
        class="new-helper__type"
        :class="{ 'new-helper__type--active': isGroup }"
        :aria-checked="isGroup"
        @click="selectGroup"
      >
        <span class="mdi" :class="GROUP_ICON" />
        <span>{{ t("group.label") }}</span>
      </button>
    </div>
    <p class="new-helper__later">{{ t("helper.later") }}</p>

    <label class="field-label field-label--required" :for="nameId">{{ t("helper.name") }}</label>
    <input
      :id="nameId"
      ref="nameInput"
      v-model="name"
      class="field-input"
      :class="{ 'is-missing': required.isMarked('name') }"
      autocomplete="off"
      aria-required="true"
      :aria-invalid="required.isMarked('name') || undefined"
      :disabled="isBusy"
    />

    <div class="new-helper__row">
      <div class="new-helper__field">
        <label class="field-label" :for="folderId">{{ t("helper.folder") }}</label>
        <FolderPathField
          :id="folderId"
          v-model="folder"
          :folders="allPaths"
          :label="t('helper.folder')"
          :placeholder="t('detail.categoryPlaceholder')"
        />
      </div>
      <label class="new-helper__field">
        <span class="field-label">{{ t("helper.icon") }}</span>
        <input v-model="icon" class="field-input" placeholder="mdi:lightbulb" autocomplete="off" />
      </label>
    </div>

    <template v-if="isGroup">
      <GroupKindField
        ref="kindField"
        :draft="group"
        :kinds="groupKinds"
        :is-missing="required.isMarked('kind')"
        @choose="(kind) => chooseNewGroupKind({ draft: group, kind })"
      />
      <GroupFields
        ref="groupFields"
        v-model="group.settings"
        :kind="group.kind"
        :missing="[]"
        :self-id="null"
        :can-drop="false"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :is-type-missing="required.isMarked('type')"
        @add="(entityId) => addNewGroupMember({ draft: group, entityId })"
        @remove="(entityId) => removeNewGroupMember({ draft: group, entityId })"
      />
    </template>
    <template v-else>
      <HelperSettingsFields
        ref="fieldsView"
        v-model="settings"
        :type="type"
        :invalid-fields="isProblemShown ? (problem?.fields ?? []) : []"
        :missing-fields="missingSettings"
      />
      <p v-if="isProblemShown && problem" class="field-problem" role="alert">
        {{ t(`helperSettings.problems.${problem.message}`) }}
      </p>
    </template>

    <template #buttons>
      <MissingNote
        :labels="required.openLabels.value"
        :reason="isProblemShown && problem ? t('helperSettings.fixFirst') : null"
      />
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !required.isComplete.value || problem }"
        :disabled="isBusy"
        :aria-disabled="!required.isComplete.value || Boolean(problem) || undefined"
        :aria-busy="isBusy"
      >
        {{ t("common.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import GroupFields from "@/components/helpers/groups/GroupFields.vue";
import GroupKindField from "@/components/helpers/groups/GroupKindField.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useGroupRequiredFields } from "@/composables/groups/useGroupRequiredFields";
import { GROUP_ICON, type GroupKind } from "@/constants/groupHelpers";
import {
  DEFAULT_HELPER_SETTINGS,
  HELPER_TYPE_ICON,
  HELPER_TYPES,
  type HelperSettings,
  type HelperType,
} from "@/constants/helpers";
import { fetchGroupKinds, type NewGroupWithIcon } from "@/services/groupHelpersService";
import type { NewHelper } from "@/services/helpersService";
import {
  helperSettingsProblem,
  isSettingEmpty,
  REQUIRED_HELPER_SETTINGS,
} from "@/utils/helperSettings";
import {
  addNewGroupMember,
  chooseNewGroupKind,
  emptyNewGroup,
  removeNewGroupMember,
} from "@/utils/newGroupDraft";

import HelperSettingsFields from "./HelperSettingsFields.vue";

const props = defineProps<{
  /** Folder to suggest, usually the one selected in the tree. */
  initialFolder: string | null;
  /** Existing folder paths, offered as suggestions. */
  allPaths: string[];
  isBusy: boolean;
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [helper: NewHelper];
  confirmGroup: [group: NewGroupWithIcon];
}>();

const { t } = useI18n();
const nameId = useId();
const folderId = useId();
const nameInput = useTemplateRef("nameInput");

const type = ref<HelperType>("input_boolean");
const name = ref("");
const icon = ref("");
const folder = ref(props.initialFolder ?? "");
const settings = ref<HelperSettings>(structuredClone(DEFAULT_HELPER_SETTINGS.input_boolean));
const fieldsView = useTemplateRef("fieldsView");

/** "Gruppe": its own fields; name, folder and icon stay as typed. */
const isGroup = ref(false);
const group = ref(emptyNewGroup(null));
/** The kinds HA offers; null until known (then every kind HomeAce Studio knows). */
const groupKinds = ref<GroupKind[] | null>(null);
const kindField = useTemplateRef("kindField");
const groupFields = useTemplateRef("groupFields");

/** The name, and what Home Assistant needs for the type (min and max, options). */
const helperRequired = useRequiredFields(() => [
  {
    key: "name",
    label: t("helper.name"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => nameInput.value,
  },
  ...(REQUIRED_HELPER_SETTINGS[type.value] ?? []).map((key) => ({
    key,
    label: t(`helper.fields.${key}`),
    isEmpty: isSettingEmpty(settings.value, key),
    focusTarget: () => fieldsView.value?.inputFor(key),
  })),
]);
/** A group: its name, "Art der Gruppe" and the "Typ" of a sensor group. */
const groupRequired = useGroupRequiredFields({
  name: () => name.value,
  kind: () => group.value.kind,
  settings: () => group.value.settings,
  focus: {
    name: () => nameInput.value,
    kind: () => kindField.value,
    type: () => (groupFields.value ? { focus: () => groupFields.value?.focusType() } : null),
  },
});
/** Whichever part is shown: a helper type or a group. */
const shown = () => (isGroup.value ? groupRequired : helperRequired);
const required = {
  isComplete: computed(() => shown().isComplete.value),
  openLabels: computed(() => shown().openLabels.value),
  isMarked: (key: string) => shown().isMarked(key),
  check: () => shown().check(),
};
const missingSettings = computed(() =>
  (REQUIRED_HELPER_SETTINGS[type.value] ?? []).filter(helperRequired.isMarked),
);
/** A wrong value such as max below min, checked like in the helper's settings. */
const problem = computed(() =>
  !isGroup.value && helperRequired.isComplete.value
    ? helperSettingsProblem({ type: type.value, settings: settings.value })
    : null,
);
/** Wrong values are named after a click on "Anlegen", like empty required fields. */
const isProblemShown = ref(false);

watch(problem, (next) => {
  if (!next) isProblemShown.value = false;
});

/** Each type starts from its own defaults; switching type discards the other type's values. */
function selectType(next: HelperType): void {
  isGroup.value = false;
  type.value = next;
  settings.value = structuredClone(DEFAULT_HELPER_SETTINGS[next]);
  isProblemShown.value = false;
  helperRequired.reset();
}

async function selectGroup(): Promise<void> {
  if (isGroup.value) return;
  isGroup.value = true;
  group.value = emptyNewGroup(null);
  groupRequired.reset();
  if (groupKinds.value) return;

  try {
    groupKinds.value = await fetchGroupKinds();
  } catch (error) {
    // Without HA's list every kind HomeAce Studio knows is offered; HA refuses one it lacks.
    console.error("Loading the group kinds failed", error);
  }
}

function submit(): void {
  const trimmedName = name.value.trim();

  if (!required.check()) return;
  if (problem.value) {
    isProblemShown.value = true;
    return;
  }

  const common = {
    name: trimmedName,
    icon: icon.value.trim() || undefined,
    categoryPath: folder.value.trim() || null,
  };
  if (!isGroup.value) {
    emit("confirm", { ...common, type: type.value, settings: settings.value });
    return;
  }
  const { kind } = group.value;
  if (kind) emit("confirmGroup", { ...common, kind, settings: group.value.settings });
}

onMounted(() => nameInput.value?.focus());
</script>

<style scoped>
.new-helper__types {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.new-helper__type {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 10px 6px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--muted);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}

.new-helper__type .mdi {
  color: var(--kind-helper);
  font-size: 22px;
}

.new-helper__type:hover {
  border-color: var(--line-strong);
}

.new-helper__type--active {
  border-color: var(--kind-helper);
  background: var(--kind-helper-soft);
  color: var(--fg);
}

.new-helper__later {
  margin: 0;
  color: var(--faint);
  font-size: 12px;
}

.new-helper__row {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: 12px;
}

.new-helper__field {
  display: grid;
  gap: 5px;
}

@media (max-width: 520px) {
  .new-helper__types {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .new-helper__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
