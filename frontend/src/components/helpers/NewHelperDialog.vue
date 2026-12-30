<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('helper.title')"
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <NewHelperTypes
      :part="part"
      :type="type"
      @select-type="selectType"
      @select-group="selectGroup"
      @select-template="selectTemplate"
    />
    <p class="new-helper__later">{{ t("helper.later") }}</p>

    <!-- The dialog is the card (docs/ui/layout.md → "Edit fields"): name and folder on a full row -->
    <FormSection is-flat>
      <FormField v-slot="{ field }" :label="t('helper.name')" is-required>
        <input
          v-bind="field"
          ref="nameInput"
          v-model="name"
          class="field-input"
          :class="{ 'is-missing': required.isMarked('name') }"
          autocomplete="off"
          :aria-invalid="required.isMarked('name') || undefined"
          :disabled="isBusy"
          data-new-helper-name
        />
      </FormField>
      <FormField v-slot="{ id }" :label="t('helper.folder')">
        <FolderPathField
          :id="id"
          v-model="folder"
          :folders="allPaths"
          :label="t('helper.folder')"
          :placeholder="t('detail.categoryPlaceholder')"
        />
      </FormField>
      <FormField v-slot="{ field }" :label="t('helper.icon')" is-half>
        <input
          v-bind="field"
          v-model="icon"
          class="field-input"
          placeholder="mdi:lightbulb"
          autocomplete="off"
        />
      </FormField>
    </FormSection>

    <template v-if="part === 'group'">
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
    <template v-else-if="part === 'template'">
      <NewTemplatePart
        v-model="template"
        :kinds="templateKinds"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :is-problem-shown="isProblemShown"
      />
    </template>
    <template v-else>
      <HelperSettingsFields
        ref="fieldsView"
        v-model="settings"
        :type="type"
        :invalid-fields="isProblemShown ? (helperProblem?.fields ?? []) : []"
        :missing-fields="missingSettings"
      />
      <p v-if="isProblemShown && helperProblem" class="field-problem" role="alert">
        {{ t(`helperSettings.problems.${helperProblem.message}`) }}
      </p>
    </template>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" :reason="problemBlocked.shown.value" />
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
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import GroupFields from "@/components/helpers/groups/GroupFields.vue";
import GroupKindField from "@/components/helpers/groups/GroupKindField.vue";
import NewTemplatePart from "@/components/helpers/templates/NewTemplatePart.vue";
import { useTemplateWords } from "@/composables/templates/useTemplateWords";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useNewHelperRequired } from "@/composables/helpers/useNewHelperRequired";
import type { GroupKind } from "@/constants/groupHelpers";
import { DEFAULT_HELPER_SETTINGS, type HelperSettings, type HelperType } from "@/constants/helpers";
import {
  EDITABLE_TEMPLATE_KINDS,
  emptyTemplateSettings,
  type EditableTemplateKind,
  type TemplateSettings,
} from "@/constants/templateHelpers";
import { fetchGroupKinds, type NewGroupWithIcon } from "@/services/groupHelpersService";
import type { NewTemplateWithIcon } from "@/services/templateHelpersService";
import type { NewHelper } from "@/services/helpersService";
import { helperSettingsProblem } from "@/utils/helperSettings";
import {
  addNewGroupMember,
  chooseNewGroupKind,
  emptyNewGroup,
  removeNewGroupMember,
} from "@/utils/newGroupDraft";
import { templateProblem } from "@/utils/templates/templateSettings";

import HelperSettingsFields from "./HelperSettingsFields.vue";
import NewHelperTypes from "./NewHelperTypes.vue";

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
  confirmTemplate: [template: NewTemplateWithIcon];
}>();

const { t } = useI18n();
const nameInput = useTemplateRef("nameInput");

const type = ref<HelperType>("input_boolean");
const name = ref("");
const icon = ref("");
const folder = ref(props.initialFolder ?? "");
const settings = ref<HelperSettings>(structuredClone(DEFAULT_HELPER_SETTINGS.input_boolean));
const fieldsView = useTemplateRef("fieldsView");

/** What the dialog creates; name, folder and icon stay as typed when it changes. */
const part = ref<"helper" | "group" | "template">("helper");
const isGroup = computed(() => part.value === "group");
const group = ref(emptyNewGroup(null));
/** The kinds HA offers; null until known (then every kind HomeAce Studio knows). */
const groupKinds = ref<GroupKind[] | null>(null);
const kindField = useTemplateRef("kindField");
const groupFields = useTemplateRef("groupFields");

/** "Template" (0.17 K4): sensor or binary sensor, "Zustand" and "Darstellung". */
const template = ref<{ kind: EditableTemplateKind; settings: TemplateSettings }>({
  kind: "sensor",
  settings: emptyTemplateSettings("sensor"),
});
// HA's words load when the dialog opens, so the kinds are named in them by the time they show
const templateWords = useTemplateWords();
const templateKinds = computed(() =>
  EDITABLE_TEMPLATE_KINDS.map((kind) => ({
    value: kind,
    label: templateWords.words.value?.kinds[kind] ?? t(`templateHelper.kinds.${kind}`),
  })),
);

const { required, helperRequired, groupRequired, templateRequired, missingSettings } =
  useNewHelperRequired({
    part,
    name,
    type,
    settings,
    group,
    focus: {
      name: () => nameInput.value,
      setting: (key) => fieldsView.value?.inputFor(key),
      kind: () => kindField.value,
      type: () => (groupFields.value ? { focus: () => groupFields.value?.focusType() } : null),
    },
  });
/** A wrong value such as max below min, checked like in the helper's settings. */
const helperProblem = computed(() =>
  part.value === "helper" && helperRequired.isComplete.value
    ? helperSettingsProblem({ type: type.value, settings: settings.value })
    : null,
);
/** A template without a formula, or a unit the device class does not take (TemplateFields says it). */
const problem = computed(() =>
  part.value === "template"
    ? templateProblem({ kind: template.value.kind, settings: template.value.settings })
    : helperProblem.value,
);
/**
 * Wrong values are named after a click on "Anlegen", like empty required fields; the shared piece
 * for a button that says why (Fund 19). The fields read `isProblemShown` to mark themselves.
 */
const problemBlocked = useBlockedReason(() =>
  problem.value ? t("helperSettings.fixFirst") : null,
);
const isProblemShown = problemBlocked.isShown;

/** Each type starts from its own defaults; switching type discards the other type's values. */
function selectType(next: HelperType): void {
  part.value = "helper";
  type.value = next;
  settings.value = structuredClone(DEFAULT_HELPER_SETTINGS[next]);
  isProblemShown.value = false;
  helperRequired.reset();
}

async function selectGroup(): Promise<void> {
  if (isGroup.value) return;
  part.value = "group";
  isProblemShown.value = false;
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

function selectTemplate(): void {
  if (part.value === "template") return;
  part.value = "template";
  template.value = { kind: "sensor", settings: emptyTemplateSettings("sensor") };
  isProblemShown.value = false;
  templateRequired.reset();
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
  if (part.value === "template") {
    const { kind, settings: templateSettings } = template.value;
    emit("confirmTemplate", { ...common, kind, settings: templateSettings });
    return;
  }
  if (part.value === "helper") {
    emit("confirm", { ...common, type: type.value, settings: settings.value });
    return;
  }
  const { kind } = group.value;
  if (kind) emit("confirmGroup", { ...common, kind, settings: group.value.settings });
}

onMounted(() => nameInput.value?.focus());
</script>

<style scoped>
.new-helper__later {
  margin: 0;
  color: var(--faint);
  font-size: var(--font-size-12);
}
</style>
