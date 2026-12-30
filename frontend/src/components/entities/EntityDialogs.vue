<template>
  <ConfirmDialog
    v-if="entityActions.disabling.value"
    :title="t('visibility.disableTitle', { name: entityActions.disabling.value.name })"
    :text="t('entity.disableText')"
    :confirm-label="t('visibility.disableConfirm')"
    :is-busy="entityActions.isBusy.value"
    @cancel="entityActions.cancelDisable"
    @confirm="entityActions.confirmDisable"
  >
    <template v-if="disableUsers.length">
      <p class="entity-dialogs__warn">{{ t("visibility.disableWarning") }}</p>
      <div class="entity-dialogs__users">
        <DependencyUserRow
          v-for="user in disableUsers"
          :key="user.entityId"
          :user="user"
          :entry="entriesStore.entries.find((item) => item.entityId === user.entityId) ?? null"
          is-plain
        />
      </div>
    </template>
    <UnreadFlowsHint :unread="dependencies.unreadOf(entityActions.disabling.value.entityId)" />
  </ConfirmDialog>
  <DeviceAreaDialog
    v-if="entityActions.deviceAreaOf.value"
    :properties="entityActions.deviceAreaOf.value"
    :entities="allEntities"
    :areas="lookups.areas"
    :is-busy="entityActions.isBusy.value"
    @cancel="entityActions.cancelDeviceArea"
    @confirm="entityActions.confirmDeviceArea"
  />
  <EntityBulkAreaDialog
    v-if="entityActions.bulkAreaIds.value"
    :entities="entitiesOf(entityActions.bulkAreaIds.value)"
    :all-entities="allEntities"
    :areas="lookups.areas"
    :is-busy="entityActions.isBusy.value"
    @cancel="entityActions.cancelBulkArea"
    @confirm="entityActions.confirmBulkArea"
  />
  <SwitchAsDialog
    v-if="entityActions.switchAsOf.value"
    :target="entityActions.switchAsOf.value"
    :users="switchAsUsers"
    :is-busy="entityActions.isBusy.value"
    @cancel="entityActions.cancelSwitchAs"
    @confirm="entityActions.confirmSwitchAs"
  />
  <EntityBulkMoreDialog
    v-if="entityActions.bulkMoreIds.value"
    :entities="entitiesOf(entityActions.bulkMoreIds.value)"
    :is-busy="entityActions.isBusy.value"
    @cancel="entityActions.cancelBulkMore"
    @confirm="entityActions.confirmBulkMore"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import DependencyUserRow from "@/components/dependencies/DependencyUserRow.vue";
import UnreadFlowsHint from "@/components/dependencies/UnreadFlowsHint.vue";
import SwitchAsDialog from "@/components/helpers/switchAs/SwitchAsDialog.vue";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import DeviceAreaDialog from "./DeviceAreaDialog.vue";
import EntityBulkAreaDialog from "./EntityBulkAreaDialog.vue";
import EntityBulkMoreDialog from "./EntityBulkMoreDialog.vue";

/**
 * The dialogs of plain entities: disable?, the device's area, area and more for several, and a
 * switch "anzeigen als …".
 */
const props = defineProps<{
  entityActions: ReturnType<typeof useEntityActions>;
}>();

const { t } = useI18n();
const lookups = useLookupsStore();
const entriesStore = useEntriesStore();
const dependencies = useDependenciesStore();

const allEntities = computed(() => [...lookups.entities, ...lookups.disabledEntities]);

function entitiesOf(entityIds: readonly string[]): EntityOption[] {
  const wanted = new Set(entityIds);
  return allEntities.value.filter((entity) => wanted.has(entity.entityId));
}

/** Who still uses the entity about to be disabled (the open one, so its users are loaded). */
const disableUsers = computed(() => {
  const entityId = props.entityActions.disabling.value?.entityId;
  const current = dependencies.current;
  return entityId && current?.entityId === entityId ? current.usedBy : [];
});

/** Who uses the switch about to be shown as something else (the open one, so they are loaded). */
const switchAsUsers = computed(() => {
  const entityId = props.entityActions.switchAsOf.value?.entityId;
  const current = dependencies.current;
  return entityId && current?.entityId === entityId ? current.usedBy : [];
});
</script>

<style scoped>
.entity-dialogs__warn {
  margin: 14px 0 8px;
  color: var(--fg);
  font-weight: 600;
}

/* No `overflow: hidden`: the dialog's grid would shrink the list instead of scrolling (0.18) */
.entity-dialogs__users {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
</style>
