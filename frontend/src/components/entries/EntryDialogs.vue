<template>
  <ConfirmDialog
    v-if="entryActions.deletingEntry.value"
    :title="t(`delete.title.${entryActions.deletingEntry.value.kind}`)"
    :text="
      t(`delete.text.${entryActions.deletingEntry.value.kind}`, {
        name: entryActions.deletingEntry.value.name,
      })
    "
    :confirm-label="deleteLabel"
    :is-busy="entryActions.isBusy.value || deleting.isSearching.value"
    :is-waiting="!entryActions.isBusy.value && deleting.isSearching.value"
    @cancel="entryActions.cancelDelete"
    @confirm="entryActions.confirmDelete"
  >
    <AskedUsersNote :asked="deleting" :warning="t('deps.deleteWarning')" />
    <p v-if="isHidingGroup" class="entry-dialogs__note">{{ t("group.deleteShows") }}</p>
    <p v-if="switchAsBack !== ''" class="entry-dialogs__note" data-switch-as-back>
      {{ switchAsBack }}
    </p>
  </ConfirmDialog>
  <!-- "Ausführen" on the battery notification: run by hand it reports every device due now -->
  <ConfirmDialog
    v-if="entryActions.checkingBatteries.value"
    :title="t('battery.notify.runTitle')"
    :text="batteryCheckText"
    :confirm-label="t('battery.notify.runConfirm')"
    :is-busy="entryActions.isBusy.value"
    @cancel="entryActions.cancelBatteryCheck"
    @confirm="entryActions.confirmBatteryCheck"
  />
  <ConfirmDialog
    v-if="entryActions.disablingEntry.value"
    :title="t('visibility.disableTitle', { name: entryActions.disablingEntry.value.name })"
    :text="
      t(
        entryActions.disablingEntry.value.kind === 'automation'
          ? 'visibility.disableTextAutomation'
          : 'visibility.disableText',
      )
    "
    :confirm-label="t('visibility.disableConfirm')"
    :is-busy="entryActions.isBusy.value || disabling.isSearching.value"
    :is-waiting="!entryActions.isBusy.value && disabling.isSearching.value"
    @cancel="entryActions.cancelDisable"
    @confirm="entryActions.confirmDisable"
  >
    <AskedUsersNote :asked="disabling" :warning="t('visibility.disableWarning')" />
  </ConfirmDialog>
  <DuplicateDialog
    v-if="entryActions.duplicating.value"
    :name="entryActions.duplicating.value.entry.name"
    :is-busy="entryActions.isBusy.value"
    @cancel="entryActions.cancelDuplicate"
    @choose="(withEdits) => entryActions.confirmDuplicate({ withEdits })"
  />
  <RenameEntityDialog
    v-if="entryActions.renamingId.value"
    :entry="entryActions.renamingId.value.entry"
    :preset="entryActions.renamingId.value.preset"
    :taken-ids="takenIds"
    :is-busy="entryActions.isBusy.value"
    @cancel="entryActions.cancelRenameId"
    @confirm="
      (newEntityId, withReferences) => entryActions.confirmRenameId({ newEntityId, withReferences })
    "
  />
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import AskedUsersNote from "@/components/dependencies/AskedUsersNote.vue";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import { useAskedUsers } from "@/composables/dependencies/useAskedUsers";
import { useSwitchAsBack } from "@/composables/switchAs/useSwitchAsBack";
import { fetchGroup } from "@/services/groupHelpersService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { goesToTrash } from "@/utils/entries/entryActions";

import DuplicateDialog from "./DuplicateDialog.vue";
import RenameEntityDialog from "./RenameEntityDialog.vue";

/**
 * Asking before an entry is deleted or disabled (naming who still uses it, and the disabled flows
 * HomeAce could not read), before one with unsaved edits is duplicated, and a new entity ID.
 */
const props = defineProps<{
  entryActions: ReturnType<typeof useEntryActions>;
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();
const lookups = useLookupsStore();
const groupDrafts = useGroupDraftsStore();

// "Gibt es schon" needs every entity ID HA has.
watch(
  () => props.entryActions.renamingId.value,
  (renaming) => {
    if (renaming) void lookups.loadEntities(true);
  },
);

const takenIds = computed(
  () =>
    new Set([
      ...lookups.entities.map((entity) => entity.entityId),
      ...entriesStore.entries.map((entry) => entry.entityId),
    ]),
);

/** Who still uses the entry about to be disabled or deleted; the dialog waits until that is known. */
const disabling = useAskedUsers(() => props.entryActions.disablingEntry.value?.entityId);
const deleting = useAskedUsers(() => props.entryActions.deletingEntry.value?.entityId);

/** A group helper that hides its members: deleting it shows them again. */
const isHidingGroup = computed(() => {
  const entry = props.entryActions.deletingEntry.value;
  return Boolean(entry?.isGroupHelper && groupDrafts.views[entry.entityId]?.settings.hideMembers);
});

// Read fresh each time: deleted from the list it may not have been read yet, and "Mitglieder
// verstecken" may have changed in HA since (the last read shows until the answer is there).
watch(
  () => props.entryActions.deletingEntry.value,
  async (entry) => {
    if (!entry?.isGroupHelper) return;
    try {
      groupDrafts.noteView({ entityId: entry.entityId, view: await fetchGroup(entry.entityId) });
    } catch {
      // Without it the dialog only lacks the sentence about hidden members.
    }
  },
);

/** Deleting a "Schalter als …" helper: the switch is seen again, or stays hidden by the user. */
const { switchAsBack } = useSwitchAsBack({ deleting: props.entryActions.deletingEntry });

/** How many messages a run by hand of the battery notification sends right now. */
const batteryCheckText = computed(() => {
  const check = props.entryActions.checkingBatteries.value;
  if (!check) return "";
  if (check.count === 0) return t("battery.notify.runNone", { name: check.entry.name });
  return t("battery.notify.runText", { name: check.entry.name, count: check.count }, check.count);
});

/** "Trotzdem löschen" when others use it; "Löschen" for what goes to the trash, else for good. */
const deleteLabel = computed(() => {
  const entry = props.entryActions.deletingEntry.value;
  if (deleting.users.value.length) return t("deps.deleteAnyway");
  return entry && goesToTrash(entry.kind) ? t("delete.confirmFlow") : t("delete.confirm");
});
</script>

<style scoped>
.entry-dialogs__note {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}
</style>
