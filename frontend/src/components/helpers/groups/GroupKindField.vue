<template>
  <div class="group-kind-field">
    <span class="field-label field-label--required">{{ t("group.kindOfNew") }}</span>
    <SelectField
      ref="select"
      :class="{ 'is-missing': isMissing }"
      aria-required="true"
      :aria-invalid="isMissing || undefined"
      :model-value="draft.isKindAuto ? AUTO : (draft.kind ?? AUTO)"
      :options="options"
      :disabled="hasMembers"
      :aria-label="t('group.kindOfNew')"
      @update:model-value="choose"
    />
    <small>{{ hint }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
import { GROUP_KINDS, type GroupKind } from "@/constants/groupHelpers";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { NewGroupDraft } from "@/utils/newGroupDraft";

/**
 * "Art der Gruppe" of a new group: automatic from the first member, or chosen while it is empty.
 * With members it shows their kind; each entity fits one kind only.
 */
const props = defineProps<{
  draft: NewGroupDraft;
  /** The kinds HA offers; null until known (then every kind HomeAce Studio knows). */
  kinds: GroupKind[] | null;
  /** Still open after a click on "Anlegen" (warning frame). */
  isMissing?: boolean;
}>();

const emit = defineEmits<{ choose: [kind: GroupKind | null] }>();

const AUTO = "auto";
const select = useTemplateRef("select");

defineExpose({ focus: () => select.value?.focus() });

const { t } = useI18n();
const lookups = useLookupsStore();

const hasMembers = computed(() => props.draft.settings.members.length > 0);
const options = computed(() => {
  const { kind, kindFrom, isKindAuto } = props.draft;
  const from = kindFrom
    ? (lookups.entities.find((entity) => entity.entityId === kindFrom)?.name ?? kindFrom)
    : null;
  const autoLabel =
    isKindAuto && kind && from
      ? t("group.kindAutoFrom", { kind: t(`group.kinds.${kind}`), name: from })
      : t("group.kindAuto");

  return [
    { value: AUTO, label: autoLabel },
    ...(props.kinds ?? GROUP_KINDS).map((item) => ({
      value: item,
      label: t(`group.kinds.${item}`),
    })),
  ];
});
const hint = computed(() => {
  if (hasMembers.value) return t("group.kindByMembers");
  return props.draft.kind ? t("group.kindChosen") : t("group.kindOpen");
});

function choose(value: string): void {
  const kind = GROUP_KINDS.find((item) => item === value) ?? null;
  emit("choose", kind);
}
</script>

<style scoped>
.group-kind-field {
  display: grid;
  gap: 5px;
}

.group-kind-field small {
  color: var(--faint);
  font-size: var(--font-size-12);
  line-height: 1.4;
}
</style>
