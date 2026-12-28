<template>
  <section class="blueprint-import" data-blueprint-import>
    <header class="blueprint-import__head">
      <button
        class="back-link blueprint-import__crumb"
        type="button"
        data-import-back
        @click="leave"
      >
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
              :value="importStore.input"
              class="field-input blueprint-import__box"
              :placeholder="t('blueprints.import.placeholder')"
              :aria-label="t('blueprints.import.placeholder')"
              spellcheck="false"
              data-import-input
              @input="importStore.setInput(($event.target as HTMLTextAreaElement).value)"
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
              <span class="mdi" :class="failIcon" />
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
              <ImportReservedNote
                v-if="reservedFolder !== null"
                :folder="reservedFolder"
                :author="checked.recipe.author"
              />
              <ImportExistsNote
                :exists="importStore.preview?.exists === true"
                :recipe="checked.recipe"
              />
              <ImportSourceNote :raw="importStore.sourceRaw" />
              <ImportCutNote :cut="checked.text.cut" />
              <NewerHaNote :min-version="checked.recipe.minVersion" where="import" />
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
        <button class="btn" type="button" data-import-replace @click="askReplace">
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

    <ImportReplaceDialog
      v-if="isConfirmingReplace"
      :is-busy="importStore.isSaving"
      @cancel="isConfirmingReplace = false"
      @confirm="save('replace')"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { GateProblem } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE } from "@/core/blueprints/recipe/recipe";
import { useBlueprintImportStore, type ImportSaveMode } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { useLookText } from "@/composables/blueprints/useLookText";
import { useFileDragNearby } from "@/composables/dragDrop/useFileDragNearby";
import { refusalText } from "@/utils/blueprints/gateProblemText";

import CardColumns from "@/components/common/CardColumns.vue";

import BlueprintImportHelp from "./import/BlueprintImportHelp.vue";
import ImportCutNote from "./import/ImportCutNote.vue";
import ImportExistsNote from "./import/ImportExistsNote.vue";
import ImportReplaceDialog from "./import/ImportReplaceDialog.vue";
import ImportReservedNote from "./import/ImportReservedNote.vue";
import ImportSourceNote from "./import/ImportSourceNote.vue";
import NewerHaNote from "./import/NewerHaNote.vue";
import RecipeView from "./recipe/RecipeView.vue";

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
const failIcon = computed(() =>
  importStore.fetchFailure?.problem === "forum" ? "mdi-forum-outline" : "mdi-block-helper",
);
const isPreview = computed(() => importStore.stage === "preview");
const checked = computed(() => importStore.preview);
/** The author names Home Assistant's folder or the one of own blueprints; it goes to "imported". */
const reservedFolder = computed(() => importStore.preview?.reservedFolder ?? null);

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

const lookText = useLookText();

/**
 * "Schau drauf": a trigger from outside, locks, alarm, doors, "all", what reaches beyond devices
 * and where a formula decides what is called (core `haveALook`).
 */
const looks = computed(() =>
  checked.value?.isOk ? checked.value.looks.map((look) => lookText(look)) : [],
);

/** "Bisherige ersetzen …": the dialog asks HA about the automations on it first (Fund 82). */
function askReplace(): void {
  isConfirmingReplace.value = true;
  void importStore.planReplace();
}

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
    await blueprints.load({ isChanged: true });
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

/* Looks like every back link (.back-link in base.css); only its place here is its own */
.blueprint-import__crumb {
  margin: 0 0 6px;
}

.blueprint-import__kicker {
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.blueprint-import__head h1 {
  margin: 1px 0 0;
  font: 700 var(--font-size-26)/1.15 var(--font-display);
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

/* A file over the window: the card lights up finely dashed; over the card itself it gets frame, tint and
   shadow, like every drop area of the app (outline, so nothing moves; styles/dropTarget.css) */
@container blueprint-import (min-width: 1100px) {
  .blueprint-import__card {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    column-gap: 24px;
  }
}

.blueprint-import__card--ready {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
  outline-offset: -1px;
}

.blueprint-import__card--drop {
  outline: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), var(--surface));
  box-shadow: var(--drop-here-shadow);
  outline-offset: -1px;
}

.blueprint-import__hint,
.blueprint-import__shield {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.blueprint-import__shield {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-12-5);
}

.blueprint-import__box {
  min-height: 140px;
  resize: vertical;
  font-family: var(--font-mono);
  font-size: var(--font-size-12-5);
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
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.blueprint-import__note :deep(.mdi) {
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
  font-size: var(--font-size-13-5);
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

@media (max-width: 820px) {
  .blueprint-import__head,
  .blueprint-import__body,
  .blueprint-import__footer {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
