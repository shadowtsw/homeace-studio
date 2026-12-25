<template>
  <section class="checkup-card">
    <header class="checkup-card__head">
      <button
        class="icon-btn checkup-card__back"
        type="button"
        :aria-label="t('checkup.backToCards')"
        @click="emit('back')"
      >
        <span class="mdi mdi-arrow-left" />
      </button>
      <div>
        <div class="checkup-card__kicker">{{ t("checkup.title") }}</div>
        <h1>{{ title }}</h1>
        <p>{{ hint }}</p>
        <BatteryToolbar v-if="card === CHECKUP_BATTERY">
          <template #notify>
            <BatteryNotifyControl
              :all-category-paths="allCategoryPaths"
              @open="(id) => emit('select', id)"
            />
          </template>
        </BatteryToolbar>
      </div>
    </header>

    <div class="checkup-card__body">
      <!-- Wide: two cards side by side (docs/ui/layout.md → "Wide screens", owner 12.12.) -->
      <div class="checkup-card__cards">
        <BatteryList v-if="card === CHECKUP_BATTERY" @open="(id) => emit('select', id)" />
        <CheckupTrash v-else-if="card === CHECKUP_TRASH" @select="(id) => emit('select', id)" />

        <template v-else>
          <CheckupNamesBar
            v-if="card === 'nameInFile' && findings.length"
            v-bind="{ count: findings.length, isRunning: names.isRunning.value }"
            :progress="names.progress.value"
            :notice="names.notice.value"
            @align-all="names.align(findings)"
          />
          <div v-for="finding in findings" :key="finding.key" class="checkup-card__row">
            <span class="checkup-card__icon" :class="`kind-${finding.entryKind}`">
              <span class="mdi" :class="ENTRY_KIND_ICON[finding.entryKind]" />
            </span>
            <span class="checkup-card__main">
              <b>{{ finding.name }}</b>
              <span class="checkup-card__why">{{ reason(finding) }}</span>
              <CheckupNameNotes
                :outcome="names.outcomeText(finding.entityId)"
                :running="names.runningText(finding.entityId)"
              />
              <span v-if="finding.refs.length" class="checkup-card__refs">
                <span
                  v-for="ref in finding.refs"
                  :key="ref.entityId"
                  class="checkup-card__ref"
                  :class="{ 'checkup-card__ref--gone': finding.kind === 'gone' }"
                >
                  {{ ref.name ?? ref.entityId }}
                </span>
              </span>
            </span>
            <button
              v-if="finding.kind === 'behind' && finding.older"
              class="btn btn--sm"
              type="button"
              data-checkup-move
              @click="moveOn(finding)"
            >
              <span class="mdi mdi-arrow-up-bold" />{{
                t("blueprints.versions.moveTo", { number: finding.older.latest })
              }}
            </button>
            <button
              v-if="finding.kind === 'nameInFile'"
              class="btn btn--sm"
              type="button"
              :disabled="names.isRunning.value"
              :aria-busy="names.isBusy(finding.entityId)"
              data-checkup-align
              @click="names.align([finding])"
            >
              <span class="mdi mdi-rename-outline" />{{ t("detail.nameAlign") }}
            </button>
            <button class="btn btn--sm" type="button" @click="emit('select', finding.entityId)">
              <span class="mdi mdi-open-in-new" />{{ t("checkup.open") }}
            </button>
            <button
              class="icon-btn"
              type="button"
              :title="t('checkup.ignoreTitle')"
              :aria-label="t('checkup.ignoreTitle')"
              :disabled="busy.isBusy(BUSY_KEY.ignoreFinding(finding.key))"
              :aria-busy="busy.isBusy(BUSY_KEY.ignoreFinding(finding.key))"
              @click="ignore(finding.key)"
            >
              <span class="mdi mdi-eye-off-outline" />
            </button>
          </div>

          <!-- "Unbenutzt" is only what HomeAce could read: the disabled flows it could not are named -->
          <UnreadFlowsHint v-if="card === 'unused' && findings.length" :unread="checkup.unread" />
          <p v-if="!findings.length" class="checkup-card__empty">
            <span class="mdi mdi-check-circle-outline" />{{ t("checkup.cardEmpty") }}
          </p>

          <div v-if="checkup.ignoredCount" class="checkup-card__hidden">
            <span class="mdi mdi-eye-off-outline" />
            {{ t("checkup.hidden", { count: checkup.ignoredCount }) }}
            <button
              class="btn btn--sm"
              type="button"
              :disabled="busy.isBusy(BUSY_KEY.showHiddenFindings)"
              :aria-busy="busy.isBusy(BUSY_KEY.showHiddenFindings)"
              @click="restore"
            >
              {{ t("checkup.showHidden") }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import BatteryList from "@/components/battery/BatteryList.vue";
import BatteryNotifyControl from "@/components/battery/BatteryNotifyControl.vue";
import BatteryToolbar from "@/components/battery/BatteryToolbar.vue";
import UnreadFlowsHint from "@/components/dependencies/UnreadFlowsHint.vue";
import { useCheckupNames } from "@/composables/checkup/useCheckupNames";
import { useCheckupReason } from "@/composables/texts/useCheckupReason";
import { CHECKUP_BATTERY, CHECKUP_TRASH, type CheckupCard } from "@/constants/checkup";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import type { CheckupFinding } from "@/services/checkupService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { cardHintKey, cardTitleKey } from "@/utils/checkup/cards";

import CheckupNameNotes from "./CheckupNameNotes.vue";
import CheckupNamesBar from "./CheckupNamesBar.vue";
import CheckupTrash from "./CheckupTrash.vue";

/**
 * The content of a check-up card in the detail column: its findings with "Öffnen" and "Ignorieren",
 * or the trash. "Öffnen" shows the entry here with a way back to this card.
 */
const props = defineProps<{
  card: CheckupCard;
  /** Existing folders, for where the battery notification goes. */
  allCategoryPaths: string[];
}>();

const emit = defineEmits<{
  select: [entityId: string];
  /** Phones: back to the cards. */
  back: [];
}>();

const { t } = useI18n();
const reason = useCheckupReason();
const checkup = useCheckupStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const busy = useBusyStore();
const versions = useBlueprintVersionsStore();

const title = computed(() => t(cardTitleKey(props.card)));
const hint = computed(() => t(cardHintKey(props.card)));
const findings = computed(() => checkup.findings.filter((finding) => finding.kind === props.card));
const names = useCheckupNames(() => (props.card === "nameInFile" ? findings.value : []));

/** "Auf Version N umstellen …" for this one: the same dialog as on the blueprint (E3 c). */
function moveOn(finding: CheckupFinding): void {
  const older = finding.older;
  if (!older) return;
  const domain = finding.entryKind === "script" ? "script" : "automation";
  // One automation, like its head: the dialog says where several move at once (owner 12.12., c)
  void versions.openMove({ domain, path: older.path }, [finding.entityId], { isFromEntry: true });
}

function showError(error: unknown): void {
  toasts.show({
    text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
    tone: "error",
  });
}

async function ignore(key: string): Promise<void> {
  try {
    await checkup.ignore(key);
    toasts.show({ text: t("toast.findingIgnored") });
  } catch (error) {
    showError(error);
  }
}

async function restore(): Promise<void> {
  try {
    await busy.track(BUSY_KEY.showHiddenFindings, () => checkup.restore());
  } catch (error) {
    showError(error);
  }
}
</script>

<style scoped>
.checkup-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.checkup-card__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 18px 28px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.checkup-card__back {
  display: none;
  margin-left: -8px;
}

.checkup-card__kicker {
  color: var(--muted);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.checkup-card__head h1 {
  margin: 2px 0 4px;
  font: 700 var(--font-size-24)/1.15 var(--font-display);
  letter-spacing: -0.015em;
}

.checkup-card__head p {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.checkup-card__body {
  container: checkup-card / inline-size;
  flex: 1;
  overflow: auto;
  padding: 16px 28px 40px;
}

.checkup-card__cards {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 8px;
}

/* Two cards side by side from 1100 px of content; what is not a card (the battery list with its
   own groups, an empty note, "ausgeblendet") keeps the full row. */
@container checkup-card (min-width: 1100px) {
  .checkup-card__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 12px;
  }

  .checkup-card__cards > :deep(:not(.checkup-card__row, .checkup-trash__row)) {
    grid-column: 1 / -1;
  }
}

.checkup-card__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.checkup-card__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  font-size: var(--font-size-18);
}

.checkup-card__main {
  display: grid;
  flex: 1 1 200px;
  gap: 2px;
  min-width: 0;
}

.checkup-card__why {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.checkup-card__refs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.checkup-card__ref {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: var(--font-size-11-5);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.checkup-card__ref--gone {
  background: var(--err-soft);
  color: var(--err);
}

.checkup-card__empty {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 14px 4px;
  color: var(--muted);
}

.checkup-card__empty .mdi {
  color: var(--ok);
  font-size: var(--font-size-20);
}

.checkup-card__hidden {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 10px 4px 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

@media (max-width: 820px) {
  .checkup-card__back {
    display: inline-grid;
  }

  .checkup-card__head,
  .checkup-card__body {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
.checkup-card__head > div {
  flex: 1;
  min-width: 0;
}
</style>
