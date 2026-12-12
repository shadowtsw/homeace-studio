<template>
  <section v-if="draft" class="new-group">
    <header class="new-group__header">
      <button
        class="icon-btn new-group__back"
        type="button"
        :aria-label="t('detail.back')"
        @click="emit('back')"
      >
        <span class="mdi mdi-arrow-left" />
      </button>
      <span class="new-group__icon kind-helper">
        <span
          class="mdi"
          :class="draft.kind ? (DOMAIN_ICON[draft.kind] ?? GROUP_ICON) : GROUP_ICON"
        />
      </span>
      <div class="new-group__title">
        <div class="new-group__kind">{{ t("group.newKicker") }}</div>
        <h1>{{ draft.name.trim() || t("group.newName") }}</h1>
      </div>
    </header>

    <div class="new-group__scroll">
      <div class="new-group__body">
        <p v-if="leftOutText" class="new-group__note" role="status">
          <span class="mdi mdi-information-outline" />
          {{ leftOutText }}
        </p>
        <!-- The same sections as a group's "Einstellungen": what makes it, then Mitglieder and Verhalten;
             wide, what makes it left and the group's fields right (docs/ui/layout.md → "Wide screens") -->
        <CardColumns>
          <template #start>
            <section class="new-group__section">
              <h3>{{ t("detail.identity") }}</h3>
              <div class="new-group__card">
                <label class="new-group__field">
                  <span class="field-label field-label--required">{{ t("helper.name") }}</span>
                  <input
                    ref="nameInput"
                    v-model="draft.name"
                    class="field-input"
                    :class="{ 'is-missing': required.isMarked('name') }"
                    aria-required="true"
                    :aria-invalid="required.isMarked('name') || undefined"
                    autocomplete="off"
                    :placeholder="t('group.namePlaceholder')"
                  />
                </label>

                <div class="new-group__field">
                  <label class="field-label" :for="folderId">{{ t("helper.folder") }}</label>
                  <FolderPathField
                    :id="folderId"
                    v-model="draft.categoryPath"
                    :folders="allPaths"
                    :label="t('helper.folder')"
                    :placeholder="t('detail.categoryPlaceholder')"
                  />
                </div>

                <GroupKindField
                  ref="kindField"
                  :draft="draft"
                  :is-missing="required.isMarked('kind')"
                  :kinds="kinds"
                  @choose="(kind) => groupDrafts.chooseNewKind(kind)"
                />
              </div>
            </section>
          </template>

          <template #end>
            <GroupFields
              ref="groupFields"
              v-model="draft.settings"
              :is-type-missing="required.isMarked('type')"
              :kind="draft.kind"
              :missing="[]"
              :self-id="null"
              can-drop
              has-sections
              :is-technical-details-visible="isTechnicalDetailsVisible"
              @add="(entityId) => groupDrafts.addNewMember(entityId)"
              @remove="(entityId) => groupDrafts.removeNewMember(entityId)"
              @open="openMember"
            />
          </template>
        </CardColumns>
      </div>
    </div>

    <div class="new-group__footer">
      <SaveFooter
        :is-saving="isCreating"
        :label="t('group.notInHa')"
        :save-label="t('group.create')"
        :saving-label="t('group.creating')"
        :discard-label="t('group.discard')"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        @save="create"
        @discard="discard"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import CardColumns from "@/components/common/CardColumns.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import { useGroupRequiredFields } from "@/composables/groups/useGroupRequiredFields";
import { DOMAIN_ICON } from "@/constants/domainIcons";
import { GROUP_ICON, NEW_GROUP_ID, type GroupKind } from "@/constants/groupHelpers";
import { createGroup, fetchGroupKinds } from "@/services/groupHelpersService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

import GroupFields from "./GroupFields.vue";
import GroupKindField from "./GroupKindField.vue";

/**
 * A group that is not in HA yet, in the detail column like any open entry: entities are dragged in
 * from the list or picked with "+ Mitglied"; the first one decides the kind. It stays when another
 * entry is opened (a row with the yellow dot) and goes to HA with "In HA anlegen".
 */
defineProps<{
  allPaths: string[];
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  /** Narrow screens: back to the list. */
  back: [];
  /** The group exists in HA now; the page opens it. */
  created: [entityId: string];
  /** "Verwerfen": the draft is gone. */
  discarded: [];
}>();

const { t } = useI18n();
const groupDrafts = useGroupDraftsStore();
const trail = useDetailTrailStore();

/**
 * A member's name: its details, "← <the new group>" back here. The draft lives in the store and
 * stays while something else is open, once it has a member or a name (it always has a member
 * here); without that it would be dropped, so nothing opens then.
 */
function openMember(entityId: string): void {
  const current = draft.value;
  if (!current || !groupDrafts.isNewStarted) return;

  trail.jump({
    from: { entityId: NEW_GROUP_ID, name: current.name.trim() || t("group.newName"), tab: null },
    to: entityId,
  });
}
const entriesStore = useEntriesStore();
const lookups = useLookupsStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const folderId = useId();
const nameInput = useTemplateRef("nameInput");

const draft = computed(() => groupDrafts.newGroup);
const kinds = ref<GroupKind[] | null>(null);

const nameOf = (entityId: string): string =>
  [...lookups.entities, ...lookups.disabledEntities].find((entity) => entity.entityId === entityId)
    ?.name ?? entityId;

/** "Als Gruppe zusammenfassen": "Nicht übernommen: Tim (passt in keine Gruppe) · …". */
const leftOutText = computed((): string | null => {
  const current = draft.value;
  if (!current || current.leftOut.length === 0) return null;

  const kind = current.kind ? t(`group.kinds.${current.kind}`) : "";
  const names = current.leftOut.map(({ entityId, misfit }) =>
    t("group.leftOut.one", { name: nameOf(entityId), why: t(`group.leftOut.${misfit}`, { kind }) }),
  );
  return t("group.leftOut.title", { names: names.join(" · ") });
});
const isCreating = ref(false);

const kindField = useTemplateRef("kindField");
const groupFields = useTemplateRef("groupFields");
/** Name, "Art der Gruppe" and the "Typ" of a sensor group: "*", and marked on "In HA anlegen". */
const required = useGroupRequiredFields({
  name: () => draft.value?.name ?? "",
  kind: () => draft.value?.kind ?? null,
  settings: () => draft.value?.settings ?? null,
  focus: {
    name: () => nameInput.value,
    kind: () => kindField.value,
    type: () => (groupFields.value ? { focus: () => groupFields.value?.focusType() } : null),
  },
});

async function create(): Promise<void> {
  const current = draft.value;
  if (!current || !required.check() || !current.kind) return;

  const name = current.name.trim();
  isCreating.value = true;

  try {
    const entityId = await createGroup({
      kind: current.kind,
      name,
      categoryPath: current.categoryPath.trim() || null,
      settings: current.settings,
    });
    await entriesStore.load();
    groupDrafts.discardNew();
    toasts.show({ text: t("group.created", { name }) });
    emit("created", entityId);
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isCreating.value = false;
  }
}

function discard(): void {
  groupDrafts.discardNew();
  emit("discarded");
}

onMounted(async () => {
  if (!draft.value?.name) nameInput.value?.focus();
  try {
    kinds.value = await fetchGroupKinds();
  } catch (error) {
    // Without HA's list every kind HomeAce Studio knows is offered; HA refuses one it lacks.
    console.error("Loading the group kinds failed", error);
  }
});
</script>

<style scoped>
/* Header on top, the content scrolls in between, the footer at the bottom (as EntryDetail). */
.new-group {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.new-group__header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 14px;
  padding: 18px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.new-group__back {
  display: none;
  margin-left: -8px;
}

.new-group__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  font-size: 26px;
}

.new-group__title {
  flex: 1;
  min-width: 0;
}

.new-group__kind {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.new-group__title h1 {
  margin: 1px 0 2px;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.new-group__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.new-group__body {
  padding: 22px 28px 60px;
}

/* The same note as a copy's "left out" in the group settings. */
.new-group__note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0 0 14px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.45;
}

/* Like "Eigenschaften" (EntryProperties): heading, then a card per section */
.new-group__section {
  display: grid;
  gap: 10px;
}

.new-group__section h3 {
  margin: 0;
  font: 700 15px/1.2 var(--font-display);
}

.new-group__card {
  display: grid;
  gap: 16px;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.new-group__field {
  display: grid;
  gap: 5px;
}

.new-group__footer {
  flex: none;
}

@media (max-width: 820px) {
  .new-group__back {
    display: inline-grid;
  }

  .new-group__header,
  .new-group__body {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
