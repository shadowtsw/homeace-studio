<template>
  <section class="group-settings-view">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="isLoading" class="group-settings-view__state">{{ t("helperSettings.loading") }}</p>

    <p v-else-if="hasError || !view || !draft" class="group-settings-view__state">
      {{ t("helperSettings.error") }}
      <button class="btn" type="button" @click="load">{{ t("errors.retry") }}</button>
    </p>

    <template v-else>
      <p v-if="leftOut" class="group-settings-view__note" role="status">
        <span class="mdi mdi-information-outline" />
        {{ t("group.copyLeftOut", { count: leftOut }, leftOut) }}
      </p>

      <p v-if="circle" class="group-settings-view__problem" role="alert">
        <span class="mdi mdi-cancel" />
        <span>
          <b>{{ t("group.circleTitle") }}</b>
          {{ t("group.circleText", { way: circle.join(" → "), member: circle[1] ?? "" }) }}
        </span>
      </p>

      <!-- Sections like "Eigenschaften": Art der Gruppe, then Mitglieder and Verhalten (GroupFields);
           wide, the kind left and the group's fields right (docs/ui/layout.md → "Wide screens") -->
      <CardColumns>
        <template #start>
          <section class="group-settings-view__section">
            <h3 class="group-settings-view__title">
              {{ t("group.kind") }}
              <small v-if="isTechnicalDetailsVisible" class="mono">group · options flow</small>
            </h3>
            <div class="group-settings-view__card group-settings-view__kind">
              <span class="group-settings-view__kind-value">
                <span class="mdi" :class="DOMAIN_ICON[view.kind] ?? GROUP_ICON" />
                {{ t(`group.kinds.${view.kind}`) }}
              </span>
              <small>{{ t("group.kindFixed") }}</small>
            </div>
          </section>
        </template>

        <template #end>
          <GroupFields
            ref="groupFields"
            v-model="draft"
            :kind="view.kind"
            :is-type-missing="required.isMarked('type')"
            :missing="view.missing"
            :self-id="entry.entityId"
            :asks-on-remove="asksOnRemove"
            can-drop
            has-sections
            :is-technical-details-visible="isTechnicalDetailsVisible"
            @add="add"
            @remove="remove"
            @open="openMember"
          />
        </template>
      </CardColumns>
    </template>

    <Teleport defer to="#entry-detail-footer">
      <SaveFooter
        v-if="isDirty"
        :is-saving="isSaving"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        :note="hasRemoteChange ? t('save.remoteChanged') : null"
        @save="save"
        @discard="discard"
      />
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRaw, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import { useGroupRequiredFields } from "@/composables/groups/useGroupRequiredFields";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import { DETAIL_TAB } from "@/constants/entries";
import { GROUP_ICON, type GroupSettings } from "@/constants/groupHelpers";
import { ApiError, isChangedInHa } from "@/services/api";
import { fetchGroup, saveGroup, type GroupView } from "@/services/groupHelpersService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { circleWayNames, sameGroupSettings } from "@/utils/groupHelpers";
import { plainCopy } from "@/utils/plainCopy";

import GroupFields from "./GroupFields.vue";

/** The "Einstellungen" tab of a group helper: its members and fields, saved with "In HA speichern". */
const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();

/** The backend refuses a group that would contain itself, naming the way. */
const CONTAINS_ITSELF = "GROUP_CONTAINS_ITSELF";

const { t } = useI18n();
const toasts = useToastStore();
const messages = useMessagesStore();
const groupDrafts = useGroupDraftsStore();
const loadOrder = useLoadOrderStore();
const trail = useDetailTrailStore();
const entriesStore = useEntriesStore();
const lookups = useLookupsStore();

/** The group as HA has it, and the user's edited copy. */
const view = ref<GroupView | null>(null);
const draft = ref<GroupSettings | null>(null);
/** Members taken out that HA should show again (the answer to "wieder anzeigen?"). */
const showAgain = ref<string[]>([]);
const isLoading = ref(false);
const hasError = ref(false);
const isSaving = ref(false);
/** The group the shown settings belong to; null while another one loads. */
const loadedId = ref<string | null>(null);
/** The way of a refused save, with names; null when the last save was not refused for that. */
const circle = ref<string[] | null>(null);

const isDirty = computed(
  () =>
    draft.value !== null &&
    view.value !== null &&
    !sameGroupSettings(draft.value, view.value.settings),
);
/** HA has other settings than when the edits started. */
const hasRemoteChange = computed(() => {
  const kept = loadedId.value ? groupDrafts.edits[loadedId.value] : undefined;
  if (!kept || !view.value) return false;

  return !sameGroupSettings(kept.base, view.value.settings);
});
const groupFields = useTemplateRef("groupFields");
/** The "Typ" of a sensor group: "*", and marked on a click on "In HA speichern" while empty. */
const required = useGroupRequiredFields({
  kind: () => view.value?.kind ?? null,
  settings: () => draft.value,
  focus: {
    type: () => (groupFields.value ? { focus: () => groupFields.value?.focusType() } : null),
  },
});
const leftOut = computed(() => groupDrafts.copyNotes[props.entry.entityId] ?? 0);
/**
 * The list's pre-filter shows the members' group (GroupMembers); while the next group loads, this
 * view keeps the last one, so the pale rows never flash back to normal in between (owner, 05.12.).
 */
const openGroup = useOpenGroup();
const openGroupToken = Symbol("group-settings-view");

const nameOf = (entityId: string): string | null =>
  entriesStore.entries.find((entry) => entry.entityId === entityId)?.name ??
  lookups.entities.find((entity) => entity.entityId === entityId)?.name ??
  null;

/** "wieder anzeigen?" only where HA hides it now because of this group. */
function asksOnRemove(entityId: string): boolean {
  const saved = view.value;
  if (!saved?.settings.hideMembers) return false;

  return saved.settings.members.includes(entityId) && !saved.missing.includes(entityId);
}

function add(entityId: string): void {
  if (!draft.value) return;
  draft.value.members = [...draft.value.members, entityId];
  showAgain.value = showAgain.value.filter((id) => id !== entityId);
  circle.value = null;
}

/** A member's name: its details, "← <this group>" back to this tab (edits stay, like any switch). */
function openMember(entityId: string): void {
  trail.jump({
    from: { entityId: props.entry.entityId, name: props.entry.name, tab: DETAIL_TAB.settings },
    to: entityId,
  });
}

function remove(entityId: string, again: boolean | null): void {
  if (!draft.value) return;
  draft.value.members = draft.value.members.filter((id) => id !== entityId);
  if (again) showAgain.value = [...showAgain.value, entityId];
  circle.value = null;
}

async function load(): Promise<void> {
  const entityId = props.entry.entityId;
  isLoading.value = true;
  hasError.value = false;

  try {
    // An answer asked before a save of this group ended asks again: it may carry the old settings
    const loaded = await loadOrder.load({ entityId, fetch: () => fetchGroup(entityId) });
    // Another entry may have been opened meanwhile.
    if (entityId !== props.entry.entityId) return;
    view.value = loaded;
    groupDrafts.noteView({ entityId, view: loaded });
    // Edits made before switching to another tab or entry come back.
    const kept = groupDrafts.edits[entityId];
    draft.value = plainCopy(toRaw(kept?.value) ?? loaded.settings);
    showAgain.value = kept ? [...kept.showAgain] : [];
    loadedId.value = entityId;
  } catch {
    // Another entry may have been opened meanwhile: its own load decides
    if (entityId !== props.entry.entityId) return;
    hasError.value = true;
    // No members to show: the kept group goes
    openGroup.hide(openGroupToken);
  } finally {
    if (entityId === props.entry.entityId) isLoading.value = false;
  }
}

async function save(): Promise<void> {
  if (!draft.value || !required.check()) return;

  const { entityId, name } = props.entry;
  const members = draft.value.members;
  const again = showAgain.value.filter((id) => !members.includes(id));
  isSaving.value = true;
  circle.value = null;

  try {
    const settings = draft.value;
    // What the form shows as HA's; after the footer's note the user saves over it on purpose
    const base = view.value?.settings;
    const saved = await loadOrder.save({
      entityId,
      send: () => saveGroup({ entityId, settings, showAgain: again, base }),
    });
    groupDrafts.noteView({ entityId, view: saved });
    groupDrafts.dropEdit(entityId);
    const names = again.map((id) => nameOf(id) ?? id).join(", ");
    toasts.show({
      text: again.length
        ? t("group.savedShown", { name, names })
        : t("helperSettings.saved", { name }),
    });
    // Saving takes a moment: another group opened meanwhile never shows this group's answer
    if (entityId !== props.entry.entityId) return;
    view.value = saved;
    draft.value = plainCopy(saved.settings);
    showAgain.value = [];
  } catch (error) {
    const path = error instanceof ApiError ? error.data?.params?.path : undefined;
    const isStillOpen = entityId === props.entry.entityId;
    if (isStillOpen && error instanceof ApiError && error.messageId === CONTAINS_ITSELF && path) {
      circle.value = circleWayNames({ path: String(path), nameOf });
      return;
    }
    if (isChangedInHa(error)) {
      await showChangeInHa({ entityId, error });
      return;
    }
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isSaving.value = false;
  }
}

/**
 * Someone changed the group in HA since the form loaded it, and nothing was saved: HA's group
 * becomes the saved one, the edits stay, and the footer says so (`hasRemoteChange`) instead of a
 * toast; saving again overwrites it. Without HA's group the refusal's own text says it
 * (0.17.0, Session 27).
 */
async function showChangeInHa({ entityId, error }: { entityId: string; error: unknown }) {
  try {
    const loaded = await loadOrder.load({ entityId, fetch: () => fetchGroup(entityId) });
    groupDrafts.noteView({ entityId, view: loaded });
    if (entityId === props.entry.entityId) view.value = loaded;
  } catch {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

function discard(): void {
  if (!view.value) return;
  draft.value = plainCopy(view.value.settings);
  showAgain.value = [];
  required.reset();
  circle.value = null;
}

// Every edit goes into the store, so it survives switching tabs and entries.
watch(
  [draft, showAgain],
  ([value, again]) => {
    if (loadedId.value && view.value && value)
      groupDrafts.keepEdit({
        entityId: loadedId.value,
        saved: view.value.settings,
        value,
        showAgain: again,
      });
  },
  { deep: true },
);

watch(
  () => props.entry.entityId,
  (entityId, before) => {
    if (before) {
      groupDrafts.forgetCopyNote(before);
      // Runs before the members leave the page: the last group stays until the next one is there
      openGroup.keep(openGroupToken);
    }
    loadedId.value = null;
    view.value = null;
    draft.value = null;
    showAgain.value = [];
    circle.value = null;
    void load();
  },
  { immediate: true },
);
onBeforeUnmount(() => openGroup.hide(openGroupToken));
</script>

<style scoped>
.group-settings-view {
  position: relative;
  display: grid;
  gap: 24px;
}

.group-settings-view__section {
  display: grid;
  gap: 10px;
}

/* Like the headings of "Eigenschaften" (EntryProperties) */
.group-settings-view__title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font: 700 15px/1.2 var(--font-display);
}

.group-settings-view__title small {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 500;
}

.group-settings-view__card {
  display: grid;
  gap: 5px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.group-settings-view__kind-value {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
}

.group-settings-view__kind-value .mdi {
  color: var(--kind-helper);
  font-size: 18px;
}

.group-settings-view__kind small {
  color: var(--faint);
  font-size: 12px;
}

.group-settings-view__problem,
.group-settings-view__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.45;
}

.group-settings-view__problem {
  background: var(--err-soft);
  color: var(--err);
}

.group-settings-view__note {
  background: var(--sunken);
  color: var(--muted);
}

.group-settings-view__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}
</style>
