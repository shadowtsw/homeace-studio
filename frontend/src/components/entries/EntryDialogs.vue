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
    :is-busy="entryActions.isBusy.value"
    @cancel="entryActions.cancelDelete"
    @confirm="entryActions.confirmDelete"
  >
    <template v-if="deleteUsers.length">
      <p class="entry-dialogs__warn">{{ t("deps.deleteWarning") }}</p>
      <div class="entry-dialogs__users">
        <DependencyUserRow
          v-for="user in deleteUsers"
          :key="user.entityId"
          :user="user"
          :entry="entriesStore.entries.find((item) => item.entityId === user.entityId) ?? null"
          is-plain
        />
      </div>
    </template>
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
    :is-busy="entryActions.isBusy.value"
    @cancel="entryActions.cancelDisable"
    @confirm="entryActions.confirmDisable"
  >
    <template v-if="disableUsers.length">
      <p class="entry-dialogs__warn">{{ t("visibility.disableWarning") }}</p>
      <div class="entry-dialogs__users">
        <DependencyUserRow
          v-for="user in disableUsers"
          :key="user.entityId"
          :user="user"
          :entry="entriesStore.entries.find((item) => item.entityId === user.entityId) ?? null"
          is-plain
        />
      </div>
    </template>
  </ConfirmDialog>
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
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import DependencyUserRow from "@/components/dependencies/DependencyUserRow.vue";
import type { useEntryActions } from "@/composables/actions/useEntryActions";
import { fetchEntityProperties } from "@/services/entitiesService";
import { fetchGroup } from "@/services/groupHelpersService";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { goesToTrash } from "@/utils/entries/entryActions";

import RenameEntityDialog from "./RenameEntityDialog.vue";

/** Asking before an entry is deleted or disabled (naming who still uses it), and a new entity ID. */
const props = defineProps<{
  entryActions: ReturnType<typeof useEntryActions>;
}>();

const { t } = useI18n();
const dependencies = useDependenciesStore();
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

/** Who still uses the entry about to be disabled (the open one, so its dependencies are loaded). */
const disableUsers = computed(() => {
  const entityId = props.entryActions.disablingEntry.value?.entityId;
  const current = dependencies.current;
  return entityId && current?.entityId === entityId ? current.usedBy : [];
});

/** Who still uses the entry about to be deleted (the open one, so its dependencies are loaded). */
const deleteUsers = computed(() => {
  const entityId = props.entryActions.deletingEntry.value?.entityId;
  const current = dependencies.current;
  return entityId && current?.entityId === entityId ? current.usedBy : [];
});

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

/** Who hid the switch behind a "Schalter als …" helper: HA shows it again only if HA hid it. */
const switchHiddenBy = ref<{ switchId: string; hiddenBy: string | null } | null>(null);

watch(
  () => props.entryActions.deletingEntry.value,
  async (entry) => {
    const switchId = entry?.switchAs?.switchId;
    switchHiddenBy.value = null;
    if (switchId === undefined) return;
    try {
      const { hiddenBy } = await fetchEntityProperties(switchId);
      switchHiddenBy.value = { switchId, hiddenBy };
    } catch {
      // Without it the dialog says what happens when HA hid the switch, the usual case.
    }
  },
);

/** Deleting a "Schalter als …" helper: the switch is seen again, or stays hidden by the user. */
const switchAsBack = computed(() => {
  const switchId = props.entryActions.deletingEntry.value?.switchAs?.switchId;
  if (switchId === undefined) return "";
  const name = lookups.entities.find((entity) => entity.entityId === switchId)?.name ?? switchId;
  const known = switchHiddenBy.value?.switchId === switchId ? switchHiddenBy.value : null;
  return known?.hiddenBy === "user"
    ? t("switchAs.deleteStaysHidden", { name })
    : t("switchAs.deleteShows", { name });
});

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
  if (deleteUsers.value.length) return t("deps.deleteAnyway");
  return entry && goesToTrash(entry.kind) ? t("delete.confirmFlow") : t("delete.confirm");
});
</script>

<style scoped>
.entry-dialogs__note {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.entry-dialogs__warn {
  margin: 14px 0 8px;
  color: var(--fg);
  font-weight: 600;
}

.entry-dialogs__users {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 10px;
}
</style>
