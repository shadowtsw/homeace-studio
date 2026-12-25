<template>
  <!-- In the detail column two sections like "Eigenschaften" (heading, card); flat in a dialog -->
  <div class="group-fields" :class="{ 'group-fields--sections': hasSections }">
    <section v-if="part !== 'behavior'" class="group-fields__section">
      <h3 v-if="hasSections">{{ t("group.members") }}</h3>
      <div class="group-fields__card">
        <GroupMembers
          :members="settings.members"
          :kind="kind"
          :missing="missing"
          :self-id="selfId"
          :asks-on-remove="asksOnRemove"
          :can-drop="canDrop"
          :has-label="!hasSections"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          @add="(entityId) => emit('add', entityId)"
          @remove="(entityId, showAgain) => emit('remove', entityId, showAgain)"
          @move="move"
          @open="(entityId) => emit('open', entityId)"
        />
      </div>
    </section>

    <section v-if="part !== 'members'" class="group-fields__section">
      <h3 v-if="hasSections">{{ t("group.behavior") }}</h3>
      <div class="group-fields__card">
        <!-- On/off is always a switch (docs/ui/layout.md → "Edit fields"), its hint beside it -->
        <div class="group-fields__field">
          <span class="field-label">{{ t("group.hideMembers") }}</span>
          <span class="group-fields__toggle">
            <SwitchToggle v-model="settings.hideMembers" :label="t('group.hideMembers')" />
            <span>{{ t("group.hideMembersHint") }}</span>
          </span>
        </div>

        <div v-if="hasAll" class="group-fields__field">
          <span class="field-label">{{ t("group.all") }}</span>
          <span class="group-fields__toggle">
            <SwitchToggle
              :model-value="settings.all === true"
              :label="t('group.all')"
              @update:model-value="(isOn) => (settings.all = isOn)"
            />
            <span>{{ t("group.allHint") }}</span>
          </span>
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
            <span class="group-fields__toggle">
              <SwitchToggle
                :model-value="settings.ignoreNonNumeric === true"
                :label="t('group.ignoreNonNumeric')"
                @update:model-value="(isOn) => (settings.ignoreNonNumeric = isOn)"
              />
              <span>{{ t("group.ignoreNonNumericHint") }}</span>
            </span>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { useSensorGroupTypes } from "@/composables/groups/useSensorGroupTypes";
import { GROUP_KINDS_WITH_ALL, type GroupKind, type GroupSettings } from "@/constants/groupHelpers";
import { movedMember } from "@/utils/groupHelpers";

import GroupMembers from "./GroupMembers.vue";

/**
 * HA's fields of a group helper, the same for a new group and for its settings tab: members,
 * "Mitglieder verstecken", and per kind "Alle Entitäten" or the sensor's "Typ".
 */
const props = withDefaults(
  defineProps<{
    kind: GroupKind | null;
    /** Members HA does not have (the open group); none for a new group. */
    missing?: readonly string[];
    /** The group's own entity ID; null for a new group. */
    selfId?: string | null;
    asksOnRemove?: (entityId: string) => boolean;
    /** The members take entities dragged from the list. */
    canDrop?: boolean;
    isTechnicalDetailsVisible: boolean;
    /** The sensor's "Typ" is still open after a click on save or create (warning frame). */
    isTypeMissing?: boolean;
    /** "Mitglieder" and "Verhalten" as sections with heading and card (detail column); flat without. */
    hasSections?: boolean;
    /**
     * Only one of the two sections: a wide page puts "Mitglieder" (the drop area for the list) left
     * and "Verhalten" right (docs/ui/layout.md → "Wide screens"). Both without.
     */
    part?: "members" | "behavior";
  }>(),
  { missing: () => [], selfId: null, canDrop: false },
);

const settings = defineModel<GroupSettings>({ required: true });

const emit = defineEmits<{
  /** Adding and taking out may change the kind of a new group, so the owner does it. */
  add: [entityId: string];
  remove: [entityId: string, showAgain: boolean | null];
  /** A member's name or ID was clicked: open its details. */
  open: [entityId: string];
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
.group-fields,
.group-fields__section,
.group-fields__card {
  display: grid;
  gap: 16px;
}

/* Like "Eigenschaften" (EntryProperties): heading, then a card per section */
.group-fields--sections {
  gap: 24px;
}

.group-fields--sections .group-fields__section {
  gap: 10px;
}

.group-fields__section h3 {
  margin: 0;
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.group-fields--sections .group-fields__card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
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
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.group-fields__toggle .switch-toggle {
  margin-top: 1px;
}

.group-fields__hint {
  color: var(--faint);
  font-size: var(--font-size-12);
  line-height: 1.4;
}
</style>
