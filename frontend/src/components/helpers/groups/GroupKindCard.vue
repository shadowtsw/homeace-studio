<template>
  <section class="group-kind-card">
    <h3 class="group-kind-card__title">
      {{ t("group.kind") }}
      <small v-if="isTechnicalDetailsVisible" class="mono">group · options flow</small>
    </h3>
    <div class="group-kind-card__card">
      <span class="group-kind-card__value">
        <span class="mdi" :class="DOMAIN_ICON[kind] ?? GROUP_ICON" />
        {{ t(`group.kinds.${kind}`) }}
      </span>
      <small>{{ t("group.kindFixed") }}</small>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { DOMAIN_ICON } from "@/constants/domainIcons";
import { GROUP_ICON, type GroupKind } from "@/constants/groupHelpers";

/** "Art der Gruppe" of an existing group: the kind, which HA does not let anyone change. */
defineProps<{
  kind: GroupKind;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
</script>

<style scoped>
.group-kind-card {
  display: grid;
  gap: 10px;
}

/* Like the headings of "Eigenschaften" (EntryProperties) */
.group-kind-card__title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.group-kind-card__title small {
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 500;
}

.group-kind-card__card {
  display: grid;
  gap: 5px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.group-kind-card__value {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
}

.group-kind-card__value .mdi {
  color: var(--kind-helper);
  font-size: var(--font-size-18);
}

.group-kind-card__card small {
  color: var(--faint);
  font-size: var(--font-size-12);
}
</style>
