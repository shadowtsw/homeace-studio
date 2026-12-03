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

    <label class="field-label" :for="nameId">{{ t("helper.name") }}</label>
    <input
      :id="nameId"
      ref="nameInput"
      v-model="name"
      class="field-input"
      autocomplete="off"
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
        :draft="group"
        :kinds="groupKinds"
        @choose="(kind) => chooseNewGroupKind({ draft: group, kind })"
      />
      <GroupFields
        v-model="group.settings"
        :kind="group.kind"
        :missing="[]"
        :self-id="null"
        :can-drop="false"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        @add="(entityId) => addNewGroupMember({ draft: group, entityId })"
        @remove="(entityId) => removeNewGroupMember({ draft: group, entityId })"
      />
    </template>
    <HelperSettingsFields v-else v-model="settings" :type="type" />

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || Boolean(problem)"
        :aria-busy="isBusy"
        :title="problem ?? undefined"
      >
        {{ t("common.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import GroupFields from "@/components/helpers/groups/GroupFields.vue";
import GroupKindField from "@/components/helpers/groups/GroupKindField.vue";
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
import { newGroupProblem } from "@/utils/groupHelpers";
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

/** "Gruppe": its own fields; name, folder and icon stay as typed. */
const isGroup = ref(false);
const group = ref(emptyNewGroup(null));
/** The kinds HA offers; null until known (then every kind HomeAce Studio knows). */
const groupKinds = ref<GroupKind[] | null>(null);

/** Why "Anlegen" is not possible yet; shown as its tooltip. */
const problem = computed((): string | null => {
  if (!isGroup.value) return name.value.trim() ? null : t("group.problem.name");

  const found = newGroupProblem({
    name: name.value,
    kind: group.value.kind,
    settings: group.value.settings,
  });
  return found ? t(`group.problem.${found}`) : null;
});

/** Each type starts from its own defaults; switching type discards the other type's values. */
function selectType(next: HelperType): void {
  isGroup.value = false;
  type.value = next;
  settings.value = structuredClone(DEFAULT_HELPER_SETTINGS[next]);
}

async function selectGroup(): Promise<void> {
  if (isGroup.value) return;
  isGroup.value = true;
  group.value = emptyNewGroup(null);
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
  if (!trimmedName || problem.value) return;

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
