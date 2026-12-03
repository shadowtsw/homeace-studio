<template>
  <div class="group-fields">
    <GroupMembers
      :members="settings.members"
      :kind="kind"
      :missing="missing"
      :self-id="selfId"
      :asks-on-remove="asksOnRemove"
      :can-drop="canDrop"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      @add="(entityId) => emit('add', entityId)"
      @remove="(entityId, showAgain) => emit('remove', entityId, showAgain)"
      @move="move"
    />

    <div class="group-fields__field">
      <span class="field-label">{{ t("group.hideMembers") }}</span>
      <label class="group-fields__toggle">
        <input v-model="settings.hideMembers" type="checkbox" />
        {{ t("group.hideMembersHint") }}
      </label>
    </div>

    <div v-if="hasAll" class="group-fields__field">
      <span class="field-label">{{ t("group.all") }}</span>
      <label class="group-fields__toggle">
        <input v-model="settings.all" type="checkbox" />
        {{ t("group.allHint") }}
      </label>
    </div>

    <template v-if="kind === 'sensor'">
      <div class="group-fields__field">
        <span class="field-label field-label--required">{{ t("group.type") }}</span>
        <SelectField
          ref="typeSelect"
          :class="{ 'is-missing': isTypeMissing }"
          aria-required="true"
          :aria-invalid="isTypeMissing || undefined"
          :model-value="settings.type ?? ''"
          :options="typeOptions"
          :placeholder="t('group.typePlaceholder')"
          :aria-label="t('group.type')"
          @update:model-value="(type) => (settings.type = type)"
        />
        <small class="group-fields__hint">{{ t("group.typeHint") }}</small>
      </div>
      <div class="group-fields__field">
        <span class="field-label">{{ t("group.ignoreNonNumeric") }}</span>
        <label class="group-fields__toggle">
          <input v-model="settings.ignoreNonNumeric" type="checkbox" />
          {{ t("group.ignoreNonNumericHint") }}
        </label>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
import { useSensorGroupTypes } from "@/composables/groups/useSensorGroupTypes";
import { GROUP_KINDS_WITH_ALL, type GroupKind, type GroupSettings } from "@/constants/groupHelpers";
import { movedMember } from "@/utils/groupHelpers";

import GroupMembers from "./GroupMembers.vue";

/**
 * HA's fields of a group helper, the same for a new group and for its settings tab: members,
 * "Mitglieder verstecken", and per kind "Alle Entitäten" or the sensor's "Typ".
 */
const props = defineProps<{
  kind: GroupKind | null;
  missing: readonly string[];
  selfId: string | null;
  asksOnRemove?: (entityId: string) => boolean;
  canDrop: boolean;
  isTechnicalDetailsVisible: boolean;
  /** The sensor's "Typ" is still open after a click on save or create (warning frame). */
  isTypeMissing?: boolean;
}>();

const settings = defineModel<GroupSettings>({ required: true });

const emit = defineEmits<{
  /** Adding and taking out may change the kind of a new group, so the owner does it. */
  add: [entityId: string];
  remove: [entityId: string, showAgain: boolean | null];
}>();

const { t } = useI18n();

const hasAll = computed(() => props.kind !== null && GROUP_KINDS_WITH_ALL.includes(props.kind));
const sensorTypes = useSensorGroupTypes();
/** HA's choices in HA's order; a stored type it does not offer stays visible as it is. */
const typeOptions = computed(() => {
  const current = settings.value.type;
  const types = sensorTypes.types.value;
  const all = current && !types.includes(current) ? [...types, current] : types;

  return all.map((type) => ({ value: type, label: t(`group.types.${type}`, type) }));
});

const typeSelect = useTemplateRef("typeSelect");

defineExpose({ focusType: () => typeSelect.value?.focus() });

function move(index: number, step: -1 | 1): void {
  settings.value.members = movedMember({ members: settings.value.members, index, step });
}
</script>

<style scoped>
.group-fields {
  display: grid;
  gap: 16px;
}

.group-fields__field {
  display: grid;
  gap: 5px;
}

.group-fields__toggle {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.group-fields__toggle input {
  flex: none;
  margin-top: 2px;
}

.group-fields__hint {
  color: var(--faint);
  font-size: 12px;
  line-height: 1.4;
}
</style>
