<template>
  <section v-if="current" class="own-new" data-own-new>
    <header class="own-new__head">
      <button class="back-link" type="button" data-own-back @click="leave">
        <span class="mdi mdi-arrow-left" />{{ current.from.name }}
      </button>
      <div class="own-new__kicker">{{ t("blueprints.own.makeKicker") }}</div>
      <h1>{{ title }}</h1>
      <p>{{ t("blueprints.own.makeHint") }}</p>
    </header>

    <div class="own-new__scroll">
      <div class="own-new__body">
        <OwnSkippedNote v-if="!isSaved" :names="current.skipped" />
        <OwnIdentityCard
          ref="identity"
          :draft="current"
          :is-disabled="isSaved"
          :is-name-marked="required.isMarked('name')"
        />

        <RecipeView
          v-model:marked="marked"
          :recipe="current.recipe"
          :flow-id="ownFlowId(current)"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          :draft="isSaved ? null : current"
        />
      </div>
    </div>

    <div class="own-new__footer">
      <OwnPlanNotices v-if="!isSaved" :notices="nameNotices" />
      <SaveFooter
        v-if="!isSaved"
        :is-saving="own.isSaving"
        :label="isInHa ? changesLabel : t('blueprints.fill.notInHa')"
        :note="isInHa ? changesNote : saveNote"
        :blocked-by="blockedBy"
        :save-label="t('blueprints.own.saveNew')"
        :discard-label="t('blueprints.fill.discard')"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        data-own-save
        @save="save"
        @discard="isInHa ? own.discardToHa(current) : (isLeaving = true)"
      />
      <!-- Saved: the automation stays as it was; switching it over is offered, never done by itself -->
      <div v-else class="own-new__saved" role="status" data-own-saved>
        <span class="mdi mdi-check-circle-outline" />
        <span class="own-new__saved-text">
          {{
            current.isAdopted
              ? t("blueprints.own.adopted", { name: current.from.name })
              : t("blueprints.own.savedNew", {
                  blueprint: current.recipe.name,
                  name: current.from.name,
                })
          }}
        </span>
        <MissingNote :labels="[]" :reason="adoptBlocked.shown.value" data-blocked-reason />
        <button
          v-if="!current.isAdopted"
          type="button"
          class="btn"
          :class="{ 'btn--dimmed': adoptBlocked.isBlocked.value }"
          :disabled="own.isSaving"
          :aria-disabled="adoptBlocked.isBlocked.value || undefined"
          :title="adoptBlocked.reason.value ?? undefined"
          data-own-adopt
          @click="adoptBlocked.run(openAdopt)"
        >
          <span class="mdi mdi-swap-horizontal" />{{ t(`blueprints.own.adopt.${kind}`) }}
        </button>
        <button type="button" class="btn" data-own-open @click="openBlueprint">
          {{ t("blueprints.own.openBlueprint") }}
        </button>
        <button type="button" class="btn btn--primary" data-own-done @click="done">
          {{ t("blueprints.own.done") }}
        </button>
      </div>
    </div>

    <ConfirmDialog
      v-if="isLeaving"
      :title="t('blueprints.own.leaveTitle')"
      :text="t(`blueprints.own.leaveText.${kind}`)"
      :confirm-label="t('blueprints.fill.discard')"
      :cancel-label="t('blueprints.own.keep')"
      :is-busy="false"
      @cancel="isLeaving = false"
      @confirm="drop"
    />
    <ConfirmDialog
      v-if="isAdopting"
      :title="t(`blueprints.own.adoptTitle.${kind}`)"
      :text="adoptText"
      :confirm-label="t('blueprints.own.adoptConfirm')"
      :is-busy="own.isSaving"
      @cancel="isAdopting = false"
      @confirm="adopt"
    >
      <p v-if="isRunning" class="own-new__running" data-own-running>
        <span class="mdi mdi-play-circle-outline" />{{
          t("blueprints.versions.target.runningMove")
        }}
      </p>
    </ConfirmDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import { useOwnAdopt } from "@/composables/blueprints/useOwnAdopt";
import { useOwnBlocked } from "@/composables/blueprints/useOwnBlocked";
import { useOwnChangeWords } from "@/composables/blueprints/useOwnChangeWords";
import { useOwnNewLeave } from "@/composables/blueprints/useOwnNewLeave";
import { useOwnNewNames } from "@/composables/blueprints/useOwnNewNames";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import { ownFlowId } from "@/utils/blueprints/ownFlowId";

import OwnIdentityCard from "./OwnIdentityCard.vue";
import OwnPlanNotices from "./OwnPlanNotices.vue";
import OwnSkippedNote from "./OwnSkippedNote.vue";
import RecipeView from "../recipe/RecipeView.vue";

/**
 * "Blueprint daraus machen" (0.17 scene B, dummy version 68–72): the same page as an own blueprint,
 * not in HA yet. Things are required, everything else fixed; places move by dragging, the context
 * menu or the window. Saving makes an own blueprint; the automation stays as it was, and switching it
 * over is offered afterwards (owner 08.12., "nur A").
 */
defineProps<{
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  /** Back to the automation it came from (or to it after switching). */
  back: [entityId: string];
}>();

const { t } = useI18n();
const own = useOwnBlueprintStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const identity = useTemplateRef("identity");
const marked = ref<string | null>(null);

const current = computed(() => own.fresh);
// Switching over after saving, and what the save line says about it before (G14 review, H3)
const { kind, adoptBlocked, saveNote, adoptText, isAdopting, isRunning, openAdopt, adopt } =
  useOwnAdopt(current);
/** The blueprint's name as typed so far, or "Ohne Namen". */
const title = computed(() => {
  const name = current.value?.recipe.name.trim() ?? "";
  return name === "" ? t("blueprints.own.noName") : name;
});
const isSaved = computed(() => Boolean(current.value?.savedAs));
/** Saved, also when changed on meanwhile: the save line is then the one of any own blueprint. */
const isInHa = computed(() => Boolean(current.value?.target));
const isKept = computed(() => isSaved.value || isInHa.value);
const { isLeaving, leave, drop, done, openBlueprint } = useOwnNewLeave({
  draft: current,
  isKept,
  back: (entityId) => emit("back", entityId),
});
const { noteText, changesNote, changesLabel } = useOwnChangeWords(current);

const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("blueprints.own.title"),
    isEmpty: !current.value?.recipe.name.trim(),
    focusTarget: () => identity.value?.nameInput ?? null,
  },
]);

// A trigger formula reading a name HA does not know there: greyed out before the click (Fund 86)
const { check: nameCheck, notices: nameNotices, allowsSave } = useOwnNewNames(current);
const blockedBy = useOwnBlocked(current, nameCheck);

// Another automation: nothing stays marked
watch(
  () => current.value?.from.entityId,
  () => {
    marked.value = null;
  },
);

async function save(): Promise<void> {
  const draft = current.value;
  if (!draft || !required.check() || !(await allowsSave())) return;
  try {
    const name = draft.recipe.name.trim();
    await own.save(draft, { note: isInHa.value ? noteText.value : "" });
    // As with every other new thing: a toast too; the line on the page stays (it carries "Umstellen …")
    toasts.show({ text: t("blueprints.own.savedToast", { blueprint: name }) });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("blueprints.own.saveFailed") }),
      tone: "error",
    });
  }
}
</script>

<style scoped>
.own-new {
  container: blueprint-detail / inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.own-new__head {
  padding: 18px 28px 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.own-new__kicker {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.own-new__head h1 {
  margin: 2px 0 4px;
  font: 700 24px/1.15 var(--font-display);
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

.own-new__head p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.own-new__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.own-new__body {
  display: grid;
  gap: 14px;
  padding: 16px 28px 40px;
}

.own-new__footer {
  flex: none;
}

.own-new__saved {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px 28px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.own-new__saved > .mdi {
  color: var(--ok);
  font-size: 20px;
}

.own-new__saved-text {
  flex: 1;
  min-width: 200px;
  font-size: 13.5px;
}

/* Like the running line of the version dialogs: the warn colour, no box of its own */
.own-new__running {
  display: flex;
  gap: 6px;
  align-items: center;
  margin: 10px 0 0;
  color: var(--warn);
  font-size: 13px;
}

@media (max-width: 820px) {
  .own-new__head,
  .own-new__body,
  .own-new__saved {
    padding-left: 16px;
    padding-right: 16px;
  }
}
</style>
