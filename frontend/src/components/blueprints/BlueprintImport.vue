<template>
  <section class="blueprint-import" data-blueprint-import>
    <header class="blueprint-import__head">
      <button class="blueprint-import__crumb" type="button" data-import-back @click="leave">
        <span class="mdi mdi-arrow-left" />{{
          isPreview ? t("blueprints.import.title") : t("nav.blueprints")
        }}
      </button>
      <div class="blueprint-import__kicker">{{ kicker }}</div>
      <h1>{{ isPreview && checked?.isOk ? checked.text.name : t("blueprints.import.title") }}</h1>
    </header>

    <div class="blueprint-import__scroll">
      <div class="blueprint-import__body">
        <!-- Start: a link, a pasted text or a file; the browser gets it, never HomeAce's backend -->
        <div
          v-if="!isPreview"
          class="blueprint-import__card"
          :class="{
            'blueprint-import__card--drop': isDropOver,
            'blueprint-import__card--ready': isFileNear && !isChecking,
          }"
          data-import-card
          @dragover="onDragOver"
          @dragleave="isDropOver = false"
          @drop="onDrop"
        >
          <!-- Wide: the help with its picture left, the input right (docs/ui/layout.md → "Wide screens") -->
          <div class="blueprint-import__aside">
            <p class="blueprint-import__hint">{{ t("blueprints.import.hint") }}</p>
            <BlueprintImportHelp />
          </div>
          <div class="blueprint-import__main">
            <textarea
              v-model="importStore.input"
              class="field-input blueprint-import__box"
              :placeholder="t('blueprints.import.placeholder')"
              :aria-label="t('blueprints.import.placeholder')"
              spellcheck="false"
              data-import-input
            />
            <p v-if="isDropOver" class="blueprint-import__sign">
              {{ t("blueprints.import.drop") }}
            </p>

            <!-- Why it did not work, in words -->
            <p
              v-if="importStore.stage === 'fetchFailed' && importStore.fetchFailure"
              class="blueprint-import__note"
              :class="{
                'blueprint-import__note--err': importStore.fetchFailure.problem !== 'forum',
              }"
              data-import-failed
            >
              <span
                class="mdi"
                :class="
                  importStore.fetchFailure.problem === 'forum'
                    ? 'mdi-forum-outline'
                    : 'mdi-block-helper'
                "
              />
              <span>{{
                t(`blueprints.import.fetch.${importStore.fetchFailure.problem}`, {
                  status: importStore.fetchFailure.status ?? "",
                })
              }}</span>
            </p>
            <div
              v-if="importStore.stage === 'refused'"
              class="blueprint-import__note blueprint-import__note--err"
              data-import-refused
            >
              <span class="mdi mdi-shield-alert-outline" />
              <div>
                <b>{{ t("blueprints.import.refusedTitle") }}</b>
                {{ refusedText }}
                <ul v-if="isTechnicalDetailsVisible && problems.length > 0" class="mono">
                  <li v-for="(problem, index) in problems" :key="index">
                    {{ problem.code }} {{ problem.path }}
                  </li>
                </ul>
              </div>
            </div>
            <p
              v-if="importStore.checkError"
              class="blueprint-import__note blueprint-import__note--err"
            >
              <span class="mdi mdi-alert-circle-outline" />
              <span>{{
                messages.textFor({
                  error: importStore.checkError,
                  fallback: t("errors.actionFailed"),
                })
              }}</span>
            </p>

            <div class="blueprint-import__actions">
              <button
                class="btn btn--primary"
                type="button"
                :disabled="isChecking || !importStore.input.trim()"
                :aria-busy="isChecking"
                data-import-check
                @click="importStore.checkInput()"
              >
                <span class="mdi mdi-shield-check-outline" />
                {{ isChecking ? t("blueprints.import.checking") : t("blueprints.import.check") }}
              </button>
              <button class="btn" type="button" :disabled="isChecking" @click="fileInput?.click()">
                <span class="mdi mdi-file-upload-outline" />{{ t("blueprints.import.file") }}
              </button>
              <!-- Only the file's size and text are used, never its name or path -->
              <input
                ref="fileInput"
                class="blueprint-import__file"
                type="file"
                accept=".yaml,.yml,text/yaml,text/plain"
                tabindex="-1"
                aria-hidden="true"
                data-import-file
                @change="onFileChosen"
              />
            </div>
            <p class="blueprint-import__shield">
              <span class="mdi mdi-shield-outline" />{{ t("blueprints.import.shield") }}
            </p>
          </div>
        </div>

        <!-- Preview: what it does, then the recipe as on its own page; nothing is saved yet -->
        <template v-else-if="checked?.isOk">
          <!-- Wide: the notes left, what it does right; the recipe below over the width -->
          <CardColumns>
            <template #start>
              <p class="blueprint-import__note">
                <span class="mdi mdi-eye-outline" />
                <span>
                  <b>{{ t("blueprints.import.previewTitle") }}</b>
                  {{ t("blueprints.import.previewText") }}
                </span>
              </p>
              <p
                v-if="reservedFolder !== null"
                class="blueprint-import__note blueprint-import__note--info"
                :data-import-reserved="reservedFolder"
              >
                <span class="mdi mdi-folder-lock-outline" />
                <span>
                  <b>{{ t(`blueprints.import.reserved.${reservedFolder}.title`) }}</b>
                  {{
                    t(`blueprints.import.reserved.${reservedFolder}.text`, {
                      author: checked.recipe.author,
                    })
                  }}
                </span>
              </p>
              <p
                v-if="importStore.preview?.exists || isNamedLikeOwn"
                class="blueprint-import__note blueprint-import__note--info"
                data-import-exists
              >
                <span class="mdi mdi-sync" />
                <span>
                  <b>{{ t("blueprints.import.existsTitle") }}</b>
                  <template v-if="importStore.preview?.exists">
                    {{ t("blueprints.import.existsText") }}
                  </template>
                  <span v-if="isNamedLikeOwn" data-import-own-same-name>
                    {{ t("blueprints.import.ownSameName") }}
                  </span>
                </span>
              </p>
            </template>

            <template #end>
              <dl class="blueprint-import__does">
                <template v-if="checked.text.description">
                  <dt>{{ t("blueprints.import.does") }}</dt>
                  <dd>{{ checked.text.description }}</dd>
                </template>
                <template v-if="needs">
                  <dt>{{ t("blueprints.import.needs") }}</dt>
                  <dd>{{ needs }}</dd>
                </template>
                <template v-if="looks.length > 0">
                  <dt>{{ t("blueprints.import.look") }}</dt>
                  <dd>
                    <ul data-import-look>
                      <li v-for="(look, index) in looks" :key="index">{{ look }}</li>
                    </ul>
                  </dd>
                </template>
              </dl>
            </template>
          </CardColumns>

          <RecipeView
            :recipe="checked.recipe"
            flow-id="import-preview"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
          <p class="blueprint-import__shield">
            <span class="mdi mdi-shield-outline" />{{ t("blueprints.import.shieldDone") }}
          </p>
        </template>
      </div>
    </div>

    <footer v-if="isPreview" class="blueprint-import__footer">
      <template v-if="importStore.preview?.exists">
        <span class="blueprint-import__grow" />
        <button class="btn" type="button" data-import-replace @click="isConfirmingReplace = true">
          {{ t("blueprints.import.replaceAsk") }}
        </button>
        <button
          class="btn btn--primary"
          type="button"
          :disabled="importStore.isSaving"
          :aria-busy="importStore.isSaving"
          data-import-copy
          @click="save('copy')"
        >
          <span class="mdi mdi-content-copy" />{{ t("blueprints.import.copy") }}
        </button>
      </template>
      <template v-else>
        <span class="blueprint-import__grow" />
        <button class="btn" type="button" @click="importStore.restart()">
          {{ t("common.cancel") }}
        </button>
        <button
          class="btn btn--primary"
          type="button"
          :disabled="importStore.isSaving"
          :aria-busy="importStore.isSaving"
          data-import-save
          @click="save('new')"
        >
          <span class="mdi mdi-check" />{{ t("blueprints.import.save") }}
        </button>
      </template>
    </footer>

    <ConfirmDialog
      v-if="isConfirmingReplace"
      :title="t('blueprints.import.replaceTitle')"
      :text="replaceText"
      :confirm-label="t('blueprints.import.replace')"
      :is-busy="importStore.isSaving"
      @cancel="isConfirmingReplace = false"
      @confirm="save('replace')"
    >
      <!-- Where each came from, older left and new right; marked when they differ or one is unknown -->
      <div
        class="blueprint-import__origin"
        :class="{ 'blueprint-import__origin--differs': origin.note }"
        data-import-origin
      >
        <div>
          <span>{{ t("blueprints.import.origin.before") }}</span>
          <b>{{ origin.before }}</b>
        </div>
        <div>
          <span>{{ t("blueprints.import.origin.after") }}</span>
          <b>{{ origin.after }}</b>
        </div>
        <p v-if="origin.note" data-import-origin-note>
          <span class="mdi mdi-alert-outline" />{{ origin.note }}
        </p>
      </div>
      <ul v-if="broughtLooks.length > 0" class="blueprint-import__brought" data-import-new-looks>
        <li v-for="(line, index) in broughtLooks" :key="index">{{ line }}</li>
      </ul>
    </ConfirmDialog>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { GateProblem } from "@/core/blueprints/blueprintFormat";
import { LOOK_KIND, newLooks, type Look } from "@/core/blueprints/haveALook";
import { INGREDIENT_ROLE } from "@/core/blueprints/recipe";
import { useBlueprintImportStore, type ImportSaveMode } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { useFileDragNearby } from "@/composables/dragDrop/useFileDragNearby";
import { hasOwnNamed, sourceHost } from "@/utils/blueprints/blueprintList";
import { refusalText } from "@/utils/blueprints/gateProblemText";

import CardColumns from "@/components/common/CardColumns.vue";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";

import BlueprintImportHelp from "./BlueprintImportHelp.vue";
import RecipeView from "./RecipeView.vue";

/**
 * "Blueprint holen" (0.17 scene A5, dummy version 74): a link, a file or a pasted text; the gate
 * checks it; a preview with "Was sie tut" and the recipe; saved only on a click. Texts from the
 * blueprint are shown as plain text.
 */
defineProps<{ isTechnicalDetailsVisible: boolean }>();

const { t } = useI18n();
const importStore = useBlueprintImportStore();
const blueprints = useBlueprintsStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const fileInput = useTemplateRef("fileInput");
const isDropOver = ref(false);
const isConfirmingReplace = ref(false);

const isChecking = computed(() => importStore.stage === "checking");
const isPreview = computed(() => importStore.stage === "preview");
const checked = computed(() => importStore.preview);
/** The author names Home Assistant's folder or the one of own blueprints; it goes to "imported". */
const reservedFolder = computed(() => importStore.preview?.reservedFolder ?? null);

/** Named like an own blueprint: it goes to "Importiert" next to it, the own one is never replaced. */
const isNamedLikeOwn = computed(() => {
  const preview = importStore.preview;
  return preview?.isOk === true && hasOwnNamed(blueprints.rows, preview.recipe);
});

watch(isPreview, () => (isConfirmingReplace.value = false));

const kicker = computed(() => {
  if (!isPreview.value) return t("blueprints.import.kicker");
  return importStore.host
    ? t("blueprints.import.fromHost", { host: importStore.host })
    : t("blueprints.import.fromText");
});

const problems = computed<GateProblem[]>(() =>
  checked.value && !checked.value.isOk ? checked.value.problems : [],
);
/** Why it was refused; an unknown key by name and where (0.17.0 test finding 2). */
const refusedText = computed(() => refusalText({ problems: problems.value, t }));

/** "Braucht": the required ingredients by name. */
const needs = computed(() =>
  checked.value?.isOk
    ? checked.value.recipe.ingredients
        .filter((item) => item.role === INGREDIENT_ROLE.required)
        .map((item) => item.name)
        .join(", ")
    : "",
);

/**
 * "Schau drauf": a trigger from outside, locks, alarm, doors, "all", what reaches beyond devices
 * and where a formula decides what is called (core `haveALook`).
 */
const looks = computed(() =>
  checked.value?.isOk ? checked.value.looks.map((look) => lookText(look)) : [],
);

function lookText(look: Look): string {
  switch (look.kind) {
    case LOOK_KIND.powerful:
      return t("blueprints.import.lookPowerful", { action: look.action });
    case LOOK_KIND.formula:
      return t("blueprints.import.lookFormula");
    case LOOK_KIND.webhook:
      return look.isFromInternet
        ? t("blueprints.import.lookWebhookInternet")
        : t("blueprints.import.lookWebhook");
    default:
      return t(`blueprints.import.lookKinds.${look.kind}`);
  }
}

/**
 * "Ersetzen" (A5-2): name and author only claim to be the same blueprint, so the dialog shows where
 * each came from (older left, new right) and what the new version brings.
 */
const origin = computed(() => {
  const before = sourceHost(importStore.preview?.existingSourceUrl ?? "");
  const after = sourceHost(importStore.sourceUrl ?? "");
  const isMissing = !before || !after;
  return {
    before: before || t("blueprints.import.origin.unknown"),
    after: after || t("blueprints.import.fromText"),
    note: isMissing
      ? t("blueprints.import.origin.missing")
      : before.toLowerCase() === after.toLowerCase()
        ? ""
        : t("blueprints.import.origin.differs"),
  };
});

const broughtLooks = computed(() => {
  const preview = importStore.preview;
  if (!preview?.isOk) return [];
  return newLooks(preview.looks, preview.existingLooks ?? []).map((look) =>
    t("blueprints.import.lookNew", { look: lookText(look) }),
  );
});

const existingUsers = computed(() => {
  const preview = importStore.preview;
  if (!preview?.isOk || !preview.existingPath) return 0;
  const row = blueprints.rows.find(
    (item) => item.domain === preview.recipe.domain && item.path === preview.existingPath,
  );
  return row?.users.length ?? 0;
});

const replaceText = computed(() =>
  existingUsers.value > 0
    ? t("blueprints.import.replaceText", { count: existingUsers.value }, existingUsers.value)
    : t("blueprints.import.replaceTextUnused"),
);

/** A file anywhere over the window: the card lights up already (like every drop area). */
const isFileNear = useFileDragNearby();

function onDragOver(event: DragEvent): void {
  if (!event.dataTransfer?.types.includes("Files")) return;
  // Taken even while checking, so the browser never opens the file in place of the app
  event.preventDefault();
  event.dataTransfer.dropEffect = isChecking.value ? "none" : "copy";
  isDropOver.value = !isChecking.value;
}

function onDrop(event: DragEvent): void {
  isDropOver.value = false;
  const file = event.dataTransfer?.files[0];
  if (!file) return;
  event.preventDefault();
  // One check at a time, like the buttons: a file dropped meanwhile is not taken
  if (isChecking.value) return;
  void importStore.checkFile(file);
}

function onFileChosen(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // The same file can be chosen again after a fix
  input.value = "";
  if (file) void importStore.checkFile(file);
}

async function save(mode: ImportSaveMode): Promise<void> {
  try {
    const saved = await importStore.save(mode);
    if (!saved) return;
    await blueprints.load();
    blueprints.pick(saved);
    toasts.show({
      text:
        mode === "replace"
          ? t("blueprints.import.replaced", { name: saved.name })
          : t("blueprints.import.saved", { name: saved.name }),
    });
    isConfirmingReplace.value = false;
    importStore.close();
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

/** "←": from the preview back to the start card, from there back to the blueprints. */
function leave(): void {
  if (isPreview.value) importStore.restart();
  else importStore.close();
}
</script>

<style scoped>
.blueprint-import {
  container: blueprint-detail / inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.blueprint-import__head {
  flex: none;
  padding: 14px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-import__crumb {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0 0 6px -6px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.blueprint-import__crumb:hover {
  background: var(--hover);
  color: var(--fg);
}

.blueprint-import__kicker {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.blueprint-import__head h1 {
  margin: 1px 0 0;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
}

.blueprint-import__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.blueprint-import__body {
  container: blueprint-import / inline-size;
  display: grid;
  gap: 14px;
  padding: 18px 28px 60px;
}

.blueprint-import__card,
.blueprint-import__aside,
.blueprint-import__main {
  display: grid;
  gap: 12px;
  min-width: 0;
}

.blueprint-import__card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

/* A file over the window: the card lights up dashed; over the card itself it turns solid, like every
   drop area of the app (outline, so nothing moves) */
@container blueprint-import (min-width: 1100px) {
  .blueprint-import__card {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    column-gap: 24px;
  }
}

.blueprint-import__card--ready {
  outline: 2px dashed var(--accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--accent-soft) 50%, var(--surface));
}

.blueprint-import__card--drop {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
  background: var(--accent-soft);
}

.blueprint-import__hint,
.blueprint-import__shield {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.blueprint-import__shield {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}

.blueprint-import__box {
  min-height: 140px;
  resize: vertical;
  font-family: var(--font-mono);
  font-size: 12.5px;
}

.blueprint-import__sign {
  margin: 0;
  color: var(--accent);
  font-weight: 600;
}

.blueprint-import__file {
  display: none;
}

.blueprint-import__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.blueprint-import__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--fg);
  font-size: 13px;
  line-height: 1.45;
}

.blueprint-import__note .mdi {
  color: var(--muted);
}

.blueprint-import__note--err {
  border-color: var(--err);
}

.blueprint-import__note--err .mdi {
  color: var(--err);
}

.blueprint-import__note--info {
  border-color: var(--accent);
}

.blueprint-import__note ul {
  margin: 6px 0 0;
  padding-left: 18px;
}

.blueprint-import__does {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 6px 14px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font-size: 13.5px;
}

.blueprint-import__does dt {
  color: var(--muted);
  font-weight: 600;
}

.blueprint-import__does dd {
  margin: 0;
  white-space: pre-line;
}

.blueprint-import__does ul {
  margin: 0;
  padding-left: 18px;
}

.blueprint-import__footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 28px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-import__grow {
  flex: 1;
}

/* Replace dialog: the two origins side by side, older left (stacked on narrow screens, older on top) */
.blueprint-import__origin {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px 12px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  font-size: 13px;
}

.blueprint-import__origin > div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.blueprint-import__origin span {
  color: var(--muted);
  font-size: 12px;
}

.blueprint-import__origin b {
  overflow-wrap: anywhere;
}

.blueprint-import__origin p {
  display: flex;
  grid-column: 1 / -1;
  gap: 6px;
  margin: 2px 0 0;
}

.blueprint-import__origin--differs {
  border-color: var(--warn);
}

.blueprint-import__origin--differs .mdi {
  color: var(--warn);
}

.blueprint-import__brought {
  margin: 10px 0 0;
  padding-left: 18px;
  font-size: 13px;
}

@media (max-width: 480px) {
  .blueprint-import__origin {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 820px) {
  .blueprint-import__head,
  .blueprint-import__body,
  .blueprint-import__footer {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
