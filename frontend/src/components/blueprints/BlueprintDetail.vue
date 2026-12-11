<template>
  <section v-if="row" class="blueprint-detail">
    <header class="blueprint-detail__head">
      <button
        v-if="blueprints.returnTo"
        class="blueprint-detail__crumb"
        type="button"
        @click="emit('return')"
      >
        <span class="mdi mdi-arrow-left" />{{ blueprints.returnTo.name }}
      </button>
      <button
        v-else
        class="icon-btn blueprint-detail__back"
        type="button"
        :aria-label="t('blueprints.detail.back')"
        @click="emit('back')"
      >
        <span class="mdi mdi-arrow-left" />
      </button>
      <div class="blueprint-detail__titles">
        <div class="blueprint-detail__kicker">{{ t(`blueprints.detail.kind.${row.domain}`) }}</div>
        <h1>{{ row.name }}</h1>
        <p>{{ originLine }}</p>
      </div>
      <!-- "Teilen" (0.17, owner 11.12.): own blueprints only, always through the share page -->
      <button
        v-if="canShare"
        class="btn blueprint-detail__share"
        type="button"
        :disabled="isOwnDirty"
        :title="isOwnDirty ? t('blueprints.share.saveFirst') : undefined"
        :aria-describedby="isOwnDirty ? 'blueprint-share-why' : undefined"
        data-blueprint-share-open
        @click="openShare"
      >
        <span class="mdi mdi-share-variant-outline" />{{ t("blueprints.share.button") }}
      </button>
      <button
        v-if="canUse"
        class="btn btn--primary blueprint-detail__use"
        type="button"
        aria-busy="false"
        data-blueprint-use
        @click="use"
      >
        <span class="mdi mdi-plus" />{{ t("blueprints.detail.use") }}
      </button>
      <!-- What is shared is the saved state: said before the click, not after (question 4) -->
      <p
        v-if="canShare && isOwnDirty"
        id="blueprint-share-why"
        class="blueprint-detail__share-why"
        data-share-save-first
      >
        {{ t("blueprints.share.saveFirst") }}
      </p>
    </header>

    <!-- HA cannot load the file or it is gone: why, where it lies, and who stands still -->
    <div v-if="isUnusable(row)" class="blueprint-detail__body">
      <div class="blueprint-detail__note blueprint-detail__note--err" data-blueprint-unusable>
        <span
          class="mdi"
          :class="row.isMissing ? 'mdi-link-variant-off' : 'mdi-alert-circle-outline'"
        />
        <div>
          <b>{{
            row.isMissing ? t("blueprints.detail.missingTitle") : t("blueprints.detail.brokenTitle")
          }}</b>
          {{
            row.users.length
              ? t("blueprints.detail.standStill", { count: row.users.length }, row.users.length)
              : ""
          }}
          <template v-if="row.isMissing">{{ t("blueprints.detail.missingText") }}</template>
          <code>{{ row.path }}</code>
          <code v-if="row.error">{{ row.error }}</code>
        </div>
      </div>
      <BlueprintUsers :users="row.users" @select="(id) => emit('select', id)" />
    </div>

    <template v-else>
      <div class="blueprint-detail__tabs" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab"
          type="button"
          role="tab"
          class="blueprint-detail__tab"
          :class="{ 'blueprint-detail__tab--active': activeTab === tab }"
          :aria-selected="activeTab === tab"
          :data-blueprint-tab="tab"
          @click="activeTab = tab"
        >
          {{ t(`blueprints.detail.tabs.${tab}`) }}
          <span v-if="tab === 'users'" class="blueprint-detail__badge">{{ row.users.length }}</span>
          <span v-if="tab === 'versions' && versionCount" class="blueprint-detail__badge">{{
            versionCount
          }}</span>
        </button>
      </div>

      <div class="blueprint-detail__body">
        <BlueprintUsers
          v-if="activeTab === 'users'"
          :users="row.users"
          :older="row.older"
          :latest="row.version?.latest"
          @select="(id) => emit('select', id)"
          @move-all="versions.openMove(row)"
        />
        <BlueprintVersions
          v-else-if="activeTab === 'versions'"
          :target="row"
          @open="(number) => (openVersion = number)"
        />
        <template v-else>
          <!-- An own blueprint: name, explanation, author, source; saved by the save line (q. A) -->
          <OwnIdentityCard v-if="ownDraft" :draft="ownDraft" class="blueprint-detail__identity" />
          <div v-else-if="row.description" class="blueprint-detail__desc">
            <p :class="{ 'is-clamped': !isDescriptionOpen }">{{ row.description }}</p>
            <button
              v-if="isLongDescription"
              type="button"
              class="blueprint-detail__more"
              @click="isDescriptionOpen = !isDescriptionOpen"
            >
              {{ isDescriptionOpen ? t("blueprints.detail.less") : t("blueprints.detail.more") }}
            </button>
          </div>
          <p v-if="!row.isOwn" class="blueprint-detail__note">
            <span class="mdi mdi-lock-outline" />
            {{ t("blueprints.detail.readOnly") }}
          </p>

          <p v-if="!read || read.status === 'loading'" class="blueprint-detail__state">
            {{ t("blueprints.detail.loading") }}
          </p>
          <p v-else-if="read.status === 'error'" class="blueprint-detail__state">
            {{ messages.textFor({ error: read.error, fallback: t("errors.loadFailed") }) }}
          </p>
          <div
            v-else-if="!read.view.checked.isOk"
            class="blueprint-detail__note blueprint-detail__note--err"
          >
            <span class="mdi mdi-shield-alert-outline" />
            <div>
              <b>{{ t("blueprints.detail.refusedTitle") }}</b>
              {{ t("blueprints.detail.refusedText") }}
              <ul v-if="isTechnicalDetailsVisible" class="mono">
                <li v-for="(problem, index) in read.view.checked.problems" :key="index">
                  {{ problem.code }} {{ problem.path }}
                </li>
              </ul>
            </div>
          </div>
          <RecipeView
            v-else
            ref="recipeView"
            v-model:marked="marked"
            :recipe="ownDraft?.recipe ?? read.view.checked.recipe"
            :flow-id="blueprintKey(row)"
            :is-technical-details-visible="isTechnicalDetailsVisible"
            :draft="ownDraft"
          />
        </template>
      </div>

      <!-- An own blueprint with changes: the save line of the app (0.17 scene E) -->
      <div v-if="ownDraft && own.isDirty(ownDraft)" class="blueprint-detail__footer">
        <!-- Said before saving (owner 10.12.): what happens to the file changed outside, what drops -->
        <div v-if="footerNotices.length > 0" class="blueprint-detail__notices">
          <p
            v-for="notice in footerNotices"
            :key="notice.kind"
            class="blueprint-detail__note blueprint-detail__note--warn"
            :data-own-notice="notice.kind"
          >
            <span class="mdi" :class="notice.icon" />
            <span>{{ notice.text }}</span>
          </p>
        </div>
        <SaveFooter
          :is-saving="own.isSaving || isPlanning"
          :label="saveLabel"
          :note="changesNote"
          :blocked-by="blockedBy"
          :save-label="t('blueprints.own.save')"
          data-own-save
          @save="askSave"
          @discard="discardDraft"
        />
      </div>
    </template>

    <!-- "Für welche Automationen soll Version N gelten?" (package 6) -->
    <VersionTargetDialog
      v-if="saving && row"
      mode="save"
      :number="saving.number"
      :from="saving.from"
      :rows="saving.rows"
      :notices="saving.notices"
      :changes="noteWords"
      :is-busy="own.isSaving"
      @cancel="saving = null"
      @confirm="(picked) => saveDraft(picked, saving?.dropping ?? [])"
    />
    <BlueprintVersionDialog
      v-if="openVersion !== null && row && versionsView"
      :target="row"
      :name="row.name"
      :view="versionsView"
      :number="openVersion"
      :can-restore="ownDraft !== null"
      @pick="(number) => (openVersion = number)"
      @close="openVersion = null"
      @restore="restoreVersion"
    />
  </section>
  <section v-else class="blueprint-detail">
    <p class="blueprint-detail__state">
      {{ blueprints.hasLoaded ? t("blueprints.list.none") : t("blueprints.list.loading") }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import type { Recipe } from "@/core/blueprints/recipe";
import { sharedText } from "@/core/blueprints/share";
import { ownSourceUrl } from "@/core/blueprints/identity";
import { ApiError } from "@/services/api";
import { fetchRunning, type UpdatePlan } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintShareStore } from "@/stores/blueprintShareStore";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import { ownChanges } from "@/utils/blueprints/ownChanges";
import { plainCopy } from "@/utils/plainCopy";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import {
  BLUEPRINT_GROUP,
  blueprintKey,
  groupOf,
  isUnusable,
  sourceHost,
} from "@/utils/blueprints/blueprintList";
import {
  planNotices,
  sameNotices,
  targetRows,
  type PlanNotice,
  type TargetRow,
} from "@/utils/blueprints/versionTargets";

import BlueprintUsers from "./BlueprintUsers.vue";
import BlueprintVersionDialog from "./BlueprintVersionDialog.vue";
import BlueprintVersions from "./BlueprintVersions.vue";
import OwnIdentityCard from "./OwnIdentityCard.vue";
import RecipeView from "./RecipeView.vue";
import VersionTargetDialog from "./VersionTargetDialog.vue";

const TABS_ALL = ["recipe", "users", "versions"] as const;
type BlueprintTab = (typeof TABS_ALL)[number];
/** Longer descriptions start folded to a few lines. */
const LONG_DESCRIPTION = 200;
/** After the last change, what saving would do is asked again (S14: said before saving). */
const PREVIEW_DELAY = 800;
const DROP_CHANGED = "BLUEPRINT_VERSIONS_DROP_CHANGED";

/**
 * One blueprint in the detail column (0.17 scenes A1 and A2): where it comes from, "Verwenden",
 * the tabs "Zutaten und Ablauf" and "Benutzt von". A file HA cannot load says why instead.
 */
defineProps<{
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  /** Phones: back to the list. */
  back: [];
  /** "← <entry>": back to the entry "Aus Blueprint: …" was clicked in. */
  return: [];
  /** Open an entry made from it. */
  select: [entityId: string];
}>();

const { t } = useI18n();
const blueprints = useBlueprintsStore();
const messages = useMessagesStore();
const fillStore = useBlueprintFillStore();
const own = useOwnBlueprintStore();
const toasts = useToastStore();
const changeText = useOwnChangeText();
const versions = useBlueprintVersionsStore();
const checkup = useCheckupStore();
const marked = ref<string | null>(null);
const share = useBlueprintShareStore();
const recipeView = useTemplateRef("recipeView");
/**
 * The dialog "Für welche Automationen soll Version N gelten?"; rows null while the plan loads.
 * `from`: the version the others keep; `dropping`: what saving may drop (`allowDrop`).
 */
const saving = ref<{
  number: number;
  from: number;
  rows: TargetRow[] | null;
  notices: PlanNotice[];
  dropping: number[];
} | null>(null);
/** What saving the draft would do, asked while it has changes; null before the first answer. */
const preview = ref<UpdatePlan | null>(null);
/** Saving without the dialog asks first; the save line is busy meanwhile. */
const isPlanning = ref(false);
/** The version open in the compare dialog. */
const openVersion = ref<number | null>(null);

const row = computed(() => blueprints.selected);
const read = computed(() => blueprints.readOf(row.value));
const activeTab = ref<BlueprintTab>("recipe");
const isDescriptionOpen = ref(false);

/** Only own blueprints have versions (imported and HA's own follow with pool #22). */
const tabs = computed<readonly BlueprintTab[]>(() =>
  row.value?.isOwn ? TABS_ALL : TABS_ALL.filter((tab) => tab !== "versions"),
);
const versionsRead = computed(() => (row.value?.isOwn ? versions.readOf(row.value) : null));
const versionsView = computed(() =>
  versionsRead.value?.status === "ok" ? versionsRead.value.view : null,
);
const versionCount = computed(() => versionsView.value?.versions.length ?? 0);
/** The version the main file holds now; 1 for an own blueprint not saved by HomeAce yet. */
const currentNumber = computed(
  () => versionsView.value?.versions.at(-1)?.number ?? row.value?.version?.number ?? 1,
);

// Another blueprint starts on its recipe, with its description folded; it is read once
watch(
  () => (row.value ? blueprintKey(row.value) : null),
  () => {
    activeTab.value = "recipe";
    isDescriptionOpen.value = false;
    marked.value = null;
    openVersion.value = null;
    if (row.value && !isUnusable(row.value)) void blueprints.read(row.value);
    if (row.value?.isOwn && !isUnusable(row.value)) void versions.load(row.value);
  },
  { immediate: true },
);

/** The draft of an own blueprint HomeAce could read; others are only shown. */
const ownDraft = computed(() => {
  const current = row.value;
  if (!current?.isOwn || read.value?.status !== "ok" || !read.value.view.checked.isOk) return null;
  return own.drafts[blueprintKey(current)] ?? null;
});

// The draft starts from the saved recipe once it was read; it stays while switching, like flows.
// After saving the draft goes, and the page starts a new one from what HA holds now.
watch(
  () => ({
    view: read.value?.status === "ok" ? read.value.view : null,
    hasDraft: row.value ? Boolean(own.drafts[blueprintKey(row.value)]) : false,
  }),
  ({ view, hasDraft }) => {
    const current = row.value;
    if (hasDraft || !current?.isOwn || !view?.checked.isOk) return;
    own.draftFor(current, view.checked.recipe);
  },
  { immediate: true },
);

const changes = computed(() => (ownDraft.value ? ownChanges(ownDraft.value) : []));
/** The save line's words; a version brought back says so first ("Version 2 zurückgeholt"). */
const noteWords = computed(() => {
  const restored = ownDraft.value?.restoredFrom;
  const words = changes.value.map(changeText);
  return restored ? [t("blueprints.versions.restored", { number: restored }), ...words] : words;
});
/** The note saving sends; asking what saving would do sends the same (it counts towards the size). */
const noteText = computed(() => noteWords.value.join(", "));
const changesNote = computed(() => {
  const words = noteWords.value;
  return words.length > 2 ? `${words.slice(0, 2).join(", ")} …` : words.join(", ");
});
const saveLabel = computed(() => {
  const count = changes.value.length;
  return count > 0 || !ownDraft.value?.restoredFrom
    ? t("blueprints.own.changes", { count }, count)
    : t("blueprints.versions.restored", { number: ownDraft.value.restoredFrom });
});
const blockedBy = computed(() => {
  const count = ownDraft.value?.missing.length ?? 0;
  if (count > 0) return t("blueprints.own.blockedMissing", { count }, count);
  return ownDraft.value && ownSourceUrl(ownDraft.value.recipe.sourceUrl) === null
    ? t("blueprints.own.sourceInvalid")
    : null;
});

/** Automations on the main file; those on older versions are not touched by saving. */
const mainUsers = computed(() => {
  const older = new Set((row.value?.older ?? []).map((item) => item.entityId));
  return (row.value?.users ?? []).filter((entityId) => !older.has(entityId));
});

/** Notices above the save line; the one about the outside change only when no dialog asks. */
function footerNoticesOf(plan: UpdatePlan | null): PlanNotice[] {
  return planNotices({ plan, t }).filter(
    (notice) => notice.kind !== "outside" || mainUsers.value.length === 0,
  );
}
const footerNotices = computed(() => footerNoticesOf(preview.value));

// While the draft has changes, ask what saving would do, a moment after the last change
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewAsked = 0;
watch(
  () => [ownDraft.value?.recipe, noteText.value, ownDraft.value && own.isDirty(ownDraft.value)],
  () => {
    clearTimeout(previewTimer);
    if (!ownDraft.value?.target || !own.isDirty(ownDraft.value)) {
      previewAsked += 1;
      preview.value = null;
      return;
    }
    previewTimer = setTimeout(() => void refreshPreview().catch(() => undefined), PREVIEW_DELAY);
  },
  { deep: true, immediate: true },
);
onBeforeUnmount(() => clearTimeout(previewTimer));

/** The newest answer wins; a failure keeps the last one (saving asks again anyway). */
async function refreshPreview(): Promise<UpdatePlan | null> {
  const draft = ownDraft.value;
  if (!draft?.target) return null;
  const asked = ++previewAsked;
  const plan = await own.plan(draft, noteText.value);
  if (asked === previewAsked) preview.value = plan;
  return plan;
}

/**
 * Saving the next version. While automations run on it, the dialog asks which of them get it;
 * the others stay on the version so far (its frozen copy). Without the dialog, something new to
 * say (the file changed outside, versions that drop) shows above the save line first; the next
 * click saves.
 */
async function askSave(): Promise<void> {
  const draft = ownDraft.value;
  const current = row.value;
  if (!draft?.target || !current) return;
  if (mainUsers.value.length === 0) {
    const shown = footerNotices.value;
    isPlanning.value = true;
    let plan: UpdatePlan | null;
    try {
      plan = await refreshPreview();
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
        tone: "error",
      });
      return;
    } finally {
      isPlanning.value = false;
    }
    if (!plan) return;
    // Something the owner has not seen yet: it shows above the save line, the next click saves
    preview.value = plan;
    if (!sameNotices(shown, footerNoticesOf(plan))) return;
    await saveDraft([], plan.dropping);
    return;
  }
  const known = preview.value;
  const number = known?.next ?? currentNumber.value + 1;
  saving.value = {
    number,
    from: known?.outside ?? currentNumber.value,
    rows: null,
    notices: planNotices({ plan: known, t }),
    dropping: known?.dropping ?? [],
  };
  try {
    const [plan, running] = await Promise.all([refreshPreview(), fetchRunning(mainUsers.value)]);
    if (!saving.value || !plan) return;
    const from = plan.outside ?? currentNumber.value;
    saving.value = {
      number: plan.next,
      from,
      rows: targetRows({
        plan: plan.rows.map((item) => ({ ...item, number: from })),
        next: draft.recipe,
        before: () => draft.base,
        running: new Set(running),
      }),
      notices: planNotices({ plan, t }),
      dropping: plan.dropping,
    };
  } catch (error) {
    saving.value = null;
    toasts.show({
      text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
      tone: "error",
    });
  }
}

/**
 * `picked`: the automations that run the new version; all others stay on the version so far.
 * `allowDrop`: the versions the owner was told drop out; saving drops no other one.
 */
async function saveDraft(picked: string[], allowDrop: number[]): Promise<void> {
  const draft = ownDraft.value;
  const current = row.value;
  if (!draft || !current) return;
  const chosen = new Set(picked);
  const stayOn = mainUsers.value.filter((entityId) => !chosen.has(entityId));
  try {
    await own.save(draft, { stayOn, note: noteText.value, allowDrop });
    saving.value = null;
    marked.value = null;
    toasts.show({
      text:
        stayOn.length > 0
          ? t("blueprints.versions.savedStay", { count: stayOn.length }, stayOn.length)
          : t("blueprints.own.saved"),
    });
    await Promise.all([versions.load(current), checkup.load()]);
  } catch (error) {
    saving.value = null;
    toasts.show({
      text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
      tone: "error",
    });
    // Something else would drop now: the line above the save button shows it before the next try
    if (error instanceof ApiError && error.messageId === DROP_CHANGED) {
      void refreshPreview().catch(() => undefined);
    }
  }
}

/** "Version N zurückholen …": a draft with its content; saving makes it the next version. */
function restoreVersion({ number, recipe }: { number: number; recipe: Recipe }): void {
  const draft = ownDraft.value;
  if (!draft) return;
  own.restoreInto(draft, { recipe, number });
  openVersion.value = null;
  activeTab.value = "recipe";
}

function discardDraft(): void {
  if (ownDraft.value) own.discard(ownDraft.value);
  marked.value = null;
}

const isLongDescription = computed(() => (row.value?.description.length ?? 0) > LONG_DESCRIPTION);
const canUse = computed(
  () =>
    row.value !== null &&
    !isUnusable(row.value) &&
    read.value?.status === "ok" &&
    read.value.view.checked.isOk,
);

const canShare = computed(() => canUse.value && row.value?.isOwn === true);
const isOwnDirty = computed(() => Boolean(ownDraft.value && own.isDirty(ownDraft.value)));

/** "Teilen": the share page for the saved state (never a draft: the button waits for saving). */
function openShare(): void {
  const current = row.value;
  const checked = read.value?.status === "ok" ? read.value.view.checked : null;
  if (!current || !checked?.isOk || isOwnDirty.value) return;
  share.start(current, sharedText(plainCopy(checked.recipe)));
}

// "Zur Zutat machen" on the share page: back here, on the recipe, at the place (question 3)
watch(
  () => [share.jump, recipeView.value] as const,
  ([jump, view]) => {
    const current = row.value;
    if (!jump || !view || !current) return;
    const target = share.takeJump(blueprintKey(current));
    if (!target) return;
    activeTab.value = "recipe";
    void nextTick(() => view.goTo(target));
  },
  { immediate: true, flush: "post" },
);

/** "Verwenden": fill it in to a new automation or script (scene A3), in place of this page. */
async function use(): Promise<void> {
  const current = row.value;
  const checked = read.value?.status === "ok" ? read.value.view.checked : null;
  if (!current || !checked?.isOk) return;
  await fillStore.start({
    target: { domain: current.domain, path: current.path },
    recipe: checked.recipe,
    blueprintName: current.name,
    categoryPath: null,
    areaId: null,
  });
}

/** "Eigene Blueprint", "Importiert von github.com · Autor X", "Von Home Assistant". */
const originLine = computed(() => {
  const current = row.value;
  if (!current) return "";
  if (current.isMissing) return t("blueprints.detail.origin.missing");
  if (current.error !== null) return t("blueprints.detail.origin.broken");
  const group = groupOf(current);
  const host = sourceHost(current.sourceUrl);
  const origin =
    group === BLUEPRINT_GROUP.own
      ? t("blueprints.versions.originOwn", { number: currentNumber.value })
      : group === BLUEPRINT_GROUP.homeAssistant
        ? t("blueprints.detail.origin.homeAssistant")
        : host
          ? t("blueprints.detail.origin.importedFrom", { host })
          : t("blueprints.detail.origin.imported");
  return current.author && group !== BLUEPRINT_GROUP.own
    ? `${origin} · ${t("blueprints.detail.author", { name: current.author })}`
    : origin;
});
</script>

<style scoped>
.blueprint-detail {
  container: blueprint-detail / inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.blueprint-detail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px;
  padding: 18px 28px 14px;
  background: var(--surface);
}

.blueprint-detail__crumb {
  display: inline-flex;
  flex: 1 0 100%;
  align-items: center;
  gap: 4px;
  margin-bottom: -6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.blueprint-detail__back {
  display: none;
  margin-left: -8px;
}

.blueprint-detail__titles {
  flex: 1;
  min-width: 0;
}

.blueprint-detail__kicker {
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.blueprint-detail__head h1 {
  margin: 2px 0 4px;
  font: 700 24px/1.15 var(--font-display);
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.blueprint-detail__head p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

/* Under the head's buttons, why "Teilen" waits (dummy version 85) */
.blueprint-detail__head .blueprint-detail__share-why {
  flex: 1 0 100%;
  margin-top: -4px;
  text-align: right;
}

.blueprint-detail__tabs {
  display: flex;
  gap: 2px;
  padding: 0 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-detail__tab {
  flex: none;
  padding: 10px 12px 11px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--muted);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.blueprint-detail__tab:hover {
  color: var(--fg);
}

.blueprint-detail__tab--active {
  border-bottom-color: var(--fg);
  color: var(--fg);
}

.blueprint-detail__badge {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.blueprint-detail__body {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 14px;
  overflow: auto;
  padding: 16px 28px 40px;
}

.blueprint-detail__footer {
  flex: none;
}

.blueprint-detail__identity {
  max-width: 760px;
}

.blueprint-detail__desc p {
  margin: 0;
  white-space: pre-line;
}

.blueprint-detail__desc p.is-clamped {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.blueprint-detail__more {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

.blueprint-detail__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sunken);
  color: var(--muted);
  font-size: 13px;
}

.blueprint-detail__notices {
  display: grid;
  gap: 6px;
  padding: 10px 28px 0;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-detail__note--warn {
  border-color: var(--warn);
  background: var(--warn-soft);
  color: var(--fg);
}

.blueprint-detail__note--warn > .mdi {
  color: var(--warn);
}

.blueprint-detail__note--err {
  border-color: var(--err);
  background: var(--err-soft);
  color: var(--fg);
}

.blueprint-detail__note--err > .mdi {
  color: var(--err);
}

.blueprint-detail__note code {
  display: block;
  margin-top: 4px;
  font-family: var(--font-mono);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.blueprint-detail__state {
  padding: 30px 0;
  color: var(--muted);
  text-align: center;
}

@media (max-width: 820px) {
  .blueprint-detail__back {
    display: inline-grid;
  }

  .blueprint-detail__head,
  .blueprint-detail__body {
    padding-right: 16px;
    padding-left: 16px;
  }

  .blueprint-detail__tabs {
    padding: 0 16px;
  }

  .blueprint-detail__notices {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
