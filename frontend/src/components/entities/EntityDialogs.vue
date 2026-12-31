<template>
  <ConfirmDialog
    v-if="entityActions.disabling.value"
    :title="t('visibility.disableTitle', { name: entityActions.disabling.value.name })"
    :text="t('entity.disableText')"
    :confirm-label="t('visibility.disableConfirm')"
    :is-busy="entityActions.isBusy.value || disabling.isSearching.value"
    :is-waiting="!entityActions.isBusy.value && disabling.isSearching.value"
    @cancel="entityActions.cancelDisable"
    @confirm="entityActions.confirmDisable"
  >
    <AskedUsersNote :asked="disabling" :warning="t('visibility.disableWarning')" />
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
    :asked="showingAs"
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
import AskedUsersNote from "@/components/dependencies/AskedUsersNote.vue";
import SwitchAsDialog from "@/components/helpers/switchAs/SwitchAsDialog.vue";
import type { useEntityActions } from "@/composables/actions/useEntityActions";
import { useAskedUsers } from "@/composables/dependencies/useAskedUsers";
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

const allEntities = computed(() => [...lookups.entities, ...lookups.disabledEntities]);

function entitiesOf(entityIds: readonly string[]): EntityOption[] {
  const wanted = new Set(entityIds);
  return allEntities.value.filter((entity) => wanted.has(entity.entityId));
}

/** Who still uses the entity about to be disabled, or the switch about to be shown as something else. */
const disabling = useAskedUsers(() => props.entityActions.disabling.value?.entityId);
const showingAs = useAskedUsers(() => props.entityActions.switchAsOf.value?.entityId);
</script>
