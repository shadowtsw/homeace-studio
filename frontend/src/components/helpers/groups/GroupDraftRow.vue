<template>
  <div class="group-draft-row" :class="{ 'group-draft-row--active': isSelected }">
    <button class="group-draft-row__open" type="button" @click="emit('select', NEW_GROUP_ID)">
      <span class="group-draft-row__icon kind-helper">
        <span
          class="mdi"
          :class="draft.kind ? (DOMAIN_ICON[draft.kind] ?? GROUP_ICON) : GROUP_ICON"
        />
      </span>
      <span class="group-draft-row__main">
        <span class="group-draft-row__name">
          <span class="group-draft-row__name-text">{{
            draft.name.trim() || t("group.newName")
          }}</span>
          <span
            v-if="hasUnsavedChanges"
            class="group-draft-row__unsaved"
            :title="t('group.notInHa')"
            :aria-label="t('group.notInHa')"
          />
        </span>
        <span class="group-draft-row__sub">{{ subtitle }}</span>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DOMAIN_ICON } from "@/constants/domainIcons";
import { GROUP_ICON, NEW_GROUP_ID } from "@/constants/groupHelpers";
import type { NewGroupDraft } from "@/utils/newGroupDraft";

/**
 * The group not in HA yet as a row on top of the list, like any entry with unsaved changes: it
 * opens the draft again after another entry was opened.
 */
const props = defineProps<{
  draft: NewGroupDraft;
  isSelected: boolean;
  /** Something was put in (the yellow dot). */
  hasUnsavedChanges: boolean;
}>();

const emit = defineEmits<{ select: [entityId: string] }>();

const { t } = useI18n();

const subtitle = computed(() =>
  [t("kind.helper"), t("group.label"), t("group.draft"), props.draft.categoryPath.trim()]
    .filter(Boolean)
    .join(" · "),
);
</script>

<style scoped>
/* Looks like EntryListRow: the same size, active frame and yellow dot. */
.group-draft-row {
  display: flex;
  align-items: center;
  padding: 0 10px 0 34px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
}

.group-draft-row:hover {
  background: var(--hover);
}

.group-draft-row--active,
.group-draft-row--active:hover {
  background: var(--surface);
  border-color: var(--line-strong);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.group-draft-row__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0 9px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.group-draft-row__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  font-size: var(--font-size-18);
}

.group-draft-row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.group-draft-row__name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
}

.group-draft-row__name-text {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
}

.group-draft-row__unsaved {
  display: inline-block;
  flex: none;
  width: 7px;
  height: 7px;
  margin-left: 4px;
  border-radius: 50%;
  background: var(--warn);
}

.group-draft-row__sub {
  overflow: hidden;
  color: var(--faint);
  font-size: var(--font-size-12);
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
