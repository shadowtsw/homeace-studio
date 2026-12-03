<template>
  <Teleport to="body">
    <div class="notify-dialog" role="presentation" @click.self="!isBusy && emit('close')">
      <section
        class="notify-dialog__panel"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="ids.title"
      >
        <header class="notify-dialog__head">
          <h2 :id="ids.title">{{ t("battery.notify.title") }}</h2>
          <p>{{ t("battery.notify.sub") }}</p>
          <button
            class="icon-btn notify-dialog__x"
            type="button"
            :aria-label="t('battery.notify.close')"
            :disabled="isBusy"
            @click="emit('close')"
          >
            <span class="mdi mdi-close" />
          </button>
        </header>

        <!-- Fixed size (owner rule): rows that come and go only change what scrolls here -->
        <div class="notify-dialog__body">
          <div class="notify-form">
            <label :for="ids.percent">{{ t("battery.notify.percentLabel") }}</label>
            <SelectField
              :id="ids.percent"
              ref="first"
              v-model="percent"
              :options="
                percentChoices.map((value) => ({
                  value,
                  label: t('battery.notify.percent', { percent: value }),
                }))
              "
            />

            <label :for="ids.scope">{{ t("battery.notify.scopeLabel") }}</label>
            <SelectField
              :id="ids.scope"
              v-model="scope"
              :options="
                SCOPES.map((option) => ({
                  value: option,
                  label: t(`battery.notify.scopes.${option}`),
                }))
              "
            />

            <span :id="ids.target" class="notify-targets-label field-label--required">{{
              t("battery.notify.targetLabel")
            }}</span>
            <div
              ref="targetsBox"
              class="notify-targets"
              :class="{ 'notify-targets--missing': required.isMarked('targets') }"
            >
              <NotifyTargetList v-model="targetKeys" :choices="choices" :labelled-by="ids.target" />
            </div>

            <label :for="ids.message">{{ t("battery.notify.messageLabel") }}</label>
            <div>
              <input
                :id="ids.message"
                v-model="message"
                class="field-input"
                :maxlength="MESSAGE_MAX_LENGTH"
                autocomplete="off"
              />
              <small class="notify-form__hint">
                {{ t("battery.notify.tokensHint", { list: tokenList }) }}
              </small>
            </div>

            <label class="notify-form__check">
              <input v-model="silent" type="checkbox" />
              <span>{{ t("battery.notify.silent") }}</span>
            </label>

            <label :for="ids.repeat">{{ t("battery.notify.repeatLabel") }}</label>
            <SelectField
              :id="ids.repeat"
              v-model="repeat"
              :options="
                NOTIFY_REPEAT.map((option) => ({
                  value: option,
                  label: t(`battery.notify.repeats.${option}`),
                }))
              "
            />

            <template v-if="repeat === 'every'">
              <label :for="ids.every">{{ t("battery.notify.everyLabel") }}</label>
              <SelectField
                :id="ids.every"
                v-model="everyHours"
                :options="
                  NOTIFY_EVERY_HOURS.map((hours) => ({
                    value: hours,
                    label: t('battery.notify.every', { count: hours }, hours),
                  }))
                "
              />
            </template>

            <label v-if="repeat === 'once' && steps.length" class="notify-form__check">
              <input v-model="again" type="checkbox" />
              <span>{{ t("battery.notify.again", { steps: stepsText }) }}</span>
            </label>

            <div class="notify-form__check notify-form__quiet">
              <input
                :id="ids.quiet"
                v-model="hasQuiet"
                type="checkbox"
                :aria-label="t('battery.notify.quietLabel')"
              />
              <label :for="ids.quiet">{{ t("battery.notify.quietFrom") }}</label>
              <input
                v-model="quietFrom"
                type="time"
                class="field-input notify-form__time"
                :disabled="!hasQuiet"
                :aria-label="t('battery.notify.quietFromLabel')"
              />
              <span>{{ t("battery.notify.quietTo") }}</span>
              <input
                v-model="quietTo"
                type="time"
                class="field-input notify-form__time"
                :disabled="!hasQuiet"
                :aria-label="t('battery.notify.quietToLabel')"
              />
              <small :class="{ 'notify-form__bad': !isQuietOk }">
                {{ isQuietOk ? t("battery.notify.quietHint") : t("battery.notify.quietInvalid") }}
              </small>
            </div>

            <div v-if="perDay > NOTIFY_WARN_PER_DAY" class="notify-form__warn" role="status">
              <span class="mdi mdi-alert-outline" />
              <span>{{ t("battery.notify.warn", { count: perDay }) }}</span>
            </div>

            <span class="notify-form__sep" />

            <label :for="ids.name" class="field-label--required">
              {{ t("battery.notify.nameLabel") }}
            </label>
            <input
              :id="ids.name"
              ref="nameInput"
              v-model="name"
              class="field-input"
              :class="{ 'is-missing': required.isMarked('name') }"
              aria-required="true"
              :aria-invalid="required.isMarked('name') || undefined"
              :maxlength="NAME_MAX_LENGTH"
              autocomplete="off"
              @input="isNameTouched = true"
            />

            <label :for="ids.folder">{{ t("battery.notify.folderLabel") }}</label>
            <div>
              <FolderPathField
                :id="ids.folder"
                v-model="folder"
                :folders="allCategoryPaths"
                :label="t('battery.notify.folderLabel')"
                :placeholder="t('battery.notify.noFolder')"
              />
              <p v-if="isNewFolder" class="notify-folder-new">
                {{ t("battery.notify.newFolder", { name: folderTarget }) }}
              </p>
            </div>
          </div>

          <div class="notify-preview" aria-live="polite">
            <template v-if="firstHit">
              <span>{{ t("battery.notify.previewWho", { target: selectedLabel }) }}</span>
              <span class="notify-preview__msg">{{ previewText }}</span>
              <small v-if="hits.length > 1">
                {{ t("battery.notify.previewMore", { count: hits.length - 1 }, hits.length - 1) }}
              </small>
            </template>
            <span v-else>{{ t("battery.notify.previewNone", { percent }) }}</span>
          </div>
        </div>

        <footer class="notify-dialog__foot">
          <MissingNote :labels="required.openLabels.value" />
          <button class="btn" type="button" :disabled="isBusy" @click="emit('close')">
            {{ t("battery.notify.cancel") }}
          </button>
          <button
            class="btn btn--primary"
            type="button"
            :class="{ 'btn--dimmed': !canCreate }"
            :disabled="isBusy"
            :aria-disabled="!canCreate || undefined"
            :aria-busy="isBusy"
            @click="create"
          >
            <span class="mdi mdi-bell-plus-outline" />{{ t("battery.notify.create") }}
          </button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onKeyStroke } from "@vueuse/core";
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import FolderPathField from "@/components/common/FolderPathField.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import SelectField from "@/components/common/SelectField.vue";
import { APP_LOCALES, DEFAULT_LOCALE, type AppLocale } from "@/i18n";
import { useNotifyTargets } from "@/composables/battery/useNotifyTargets";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import type {
  NotifyChoice,
  NotifyOptions,
  NotifyRepeat,
  NotifyTarget,
} from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import {
  NOTIFY_DEFAULT_QUIET,
  NOTIFY_EVERY_HOURS,
  NOTIFY_REPEAT,
  NOTIFY_TOKENS,
  NOTIFY_WARN_PER_DAY,
  againSteps,
  fillMessage,
  isQuietValid,
  messagesPerDay,
  notifyHits,
  targetKey,
  toBackendMessage,
  type NotifyTokenWords,
} from "@/utils/battery/batteryNotify";
import { LOW_PERCENT_CHOICES } from "@/utils/battery/batteryView";
import { normalizeFolderPath } from "@/utils/categories/cleanupSelection";

import NotifyTargetList from "./NotifyTargetList.vue";

/**
 * "Bei schwacher Batterie benachrichtigen" (dummy Stand 10): sets up a normal HA automation once.
 * "Prüfen alle …" only shows for "bei jeder Prüfung", the other two need no fixed check.
 */
const props = defineProps<{
  /** Existing folders, offered for "Ablegen in". */
  allCategoryPaths: string[];
}>();

const emit = defineEmits<{
  close: [];
  created: [entityId: string];
}>();

const SCOPES = ["all", "used"] as const;
const MESSAGE_MAX_LENGTH = 200;
/** As the backend accepts flow names. */
const NAME_MAX_LENGTH = 100;

const { t, locale } = useI18n();
const battery = useBatteryStore();
const entries = useEntriesStore();
const toasts = useToastStore();
const messages = useMessagesStore();
const first = useTemplateRef("first");
const targetsBox = useTemplateRef("targetsBox");
const nameInput = useTemplateRef("nameInput");
const ids = {
  title: useId(),
  percent: useId(),
  scope: useId(),
  target: useId(),
  message: useId(),
  repeat: useId(),
  every: useId(),
  quiet: useId(),
  name: useId(),
  folder: useId(),
};

const words = computed<NotifyTokenWords>(() => ({
  device: t("battery.notify.tokens.device"),
  area: t("battery.notify.tokens.area"),
  level: t("battery.notify.tokens.level"),
  threshold: t("battery.notify.tokens.threshold"),
}));
const braced = (word: string): string => `{${word}}`;
const tokenList = computed(() =>
  NOTIFY_TOKENS.map((token) => braced(words.value[token])).join(" "),
);

const lowPercent = battery.overview?.settings.lowPercent ?? 30;
const percentChoices = computed(() =>
  [...new Set([...LOW_PERCENT_CHOICES, lowPercent])].sort((a, b) => a - b),
);
const choices = computed<NotifyChoice[]>(() => battery.notify?.choices ?? []);

const percent = ref(lowPercent);
const scope = ref<NotifyOptions["scope"]>("all");
// The first phone, or else the first way HA offers
const targetKeys = ref<string[]>(choices.value[0] ? [targetKey(choices.value[0].target)] : []);
const message = ref(
  t("battery.notify.defaultMessage", {
    device: braced(words.value.device),
    area: braced(words.value.area),
    level: braced(words.value.level),
  }),
);
const silent = ref(true);
const repeat = ref<NotifyRepeat>("once");
const everyHours = ref<number>(6);
const again = ref(true);
const hasQuiet = ref(true);
const quietFrom = ref<string>(NOTIFY_DEFAULT_QUIET.from);
const quietTo = ref<string>(NOTIFY_DEFAULT_QUIET.to);
const isNameTouched = ref(false);
const name = ref(t("battery.notify.defaultName", { percent: lowPercent }));
const folderName = t("battery.notify.folderName");
const folder = ref(folderName);
const isBusy = ref(false);

// The name follows the threshold until the user types an own one
watch(percent, (value) => {
  if (!isNameTouched.value) name.value = t("battery.notify.defaultName", { percent: value });
});

/** The folder as HA will get it; a path not there yet is created and said so below the field. */
const folderTarget = computed(() => normalizeFolderPath(folder.value) ?? "");
const isNewFolder = computed(
  () => folderTarget.value !== "" && !props.allCategoryPaths.includes(folderTarget.value),
);

const { targetsText } = useNotifyTargets();
const selectedTargets = computed<NotifyTarget[]>(() => {
  const keys = new Set(targetKeys.value);
  return choices.value
    .filter((choice) => keys.has(targetKey(choice.target)))
    .map((choice) => choice.target);
});
const selectedLabel = computed(() =>
  targetsText({ targets: selectedTargets.value, choices: choices.value }),
);

const percentText = (value: number): string => t("battery.notify.percentValue", { percent: value });
const steps = computed(() => againSteps(percent.value));
const stepsText = computed(() =>
  new Intl.ListFormat(locale.value, { type: "conjunction" }).format(steps.value.map(percentText)),
);

const quiet = computed(() =>
  hasQuiet.value ? { from: quietFrom.value, to: quietTo.value } : null,
);
const isQuietOk = computed(() => isQuietValid(quiet.value));

const hits = computed(() =>
  notifyHits(battery.devices, { percent: percent.value, scope: scope.value, silent: silent.value }),
);
const firstHit = computed(() => hits.value[0] ?? null);
const perDay = computed(() =>
  messagesPerDay({
    options: { repeat: repeat.value, everyHours: everyHours.value, quiet: quiet.value },
    hits: hits.value.length,
  }),
);

/** The sentences the automation has for a weak and for a silent device (backend, WORDS). */
const sentence = (key: "lowMessage" | "silentMessage"): string =>
  t(`battery.notify.${key}`, { device: braced("device"), area: braced("area") });

const previewText = computed(() => {
  const hit = firstHit.value;
  if (!hit) return "";
  const texts = {
    percent: message.value,
    low: sentence("lowMessage"),
    silent: sentence("silentMessage"),
  };
  return fillMessage({
    message: texts[hit.reason],
    words: words.value,
    values: {
      device: hit.device.name,
      area: hit.device.areaName ?? "",
      level: percentText(hit.device.percent ?? 0),
      threshold: percentText(percent.value),
    },
  });
});

const canCreate = computed(
  () =>
    !isBusy.value &&
    Boolean(name.value.trim()) &&
    selectedTargets.value.length > 0 &&
    isQuietOk.value,
);

/** At least one target and a name: "*", and marked on a click on "Anlegen" while missing. */
const required = useRequiredFields(() => [
  {
    key: "targets",
    label: t("battery.notify.targetLabel"),
    isEmpty: targetKeys.value.length === 0,
    focusTarget: () => targetsBox.value?.querySelector<HTMLElement>("input, button"),
  },
  {
    key: "name",
    label: t("battery.notify.nameLabel"),
    isEmpty: name.value.trim() === "",
    focusTarget: () => nameInput.value,
  },
]);

function language(): AppLocale {
  return (APP_LOCALES as readonly string[]).includes(locale.value)
    ? (locale.value as AppLocale)
    : DEFAULT_LOCALE;
}

async function create(): Promise<void> {
  const targets = selectedTargets.value;
  const trimmed = name.value.trim();
  // Quiet hours the wrong way round are already marked in red next to them.
  if (isBusy.value || !required.check() || !canCreate.value || !targets.length) return;

  isBusy.value = true;
  try {
    const entityId = await battery.createNotify({
      name: trimmed,
      categoryPath: folder.value.trim() || null,
      options: {
        percent: percent.value,
        scope: scope.value,
        targets,
        message: toBackendMessage(message.value, words.value),
        silent: silent.value,
        repeat: repeat.value,
        everyHours: everyHours.value,
        again: again.value,
        quiet: quiet.value,
        language: language(),
      },
    });
    // One wait instead of two (owner 28.11.): the dialog stays until the list shows the automation
    await entries.refresh();
    toasts.show({ text: t("battery.notify.created", { name: trimmed }) });
    emit("created", entityId);
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isBusy.value = false;
  }
}

onKeyStroke("Escape", () => {
  if (!isBusy.value) emit("close");
});
onMounted(() => first.value?.focus());
</script>

<style scoped>
.notify-dialog {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: grid;
  place-items: center;
  padding: 20px max(16px, env(safe-area-inset-right, 0px)) 20px
    max(16px, env(safe-area-inset-left, 0px));
  background: var(--scrim);
}

/* Fixed size (owner rule): rows that come and go never resize it; the body scrolls. */
.notify-dialog__panel {
  display: flex;
  flex-direction: column;
  width: min(600px, 100%);
  height: min(740px, 100%);
  overflow: hidden;
  padding: 20px 22px 0;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.notify-dialog__head {
  position: relative;
  flex: none;
  margin-bottom: 12px;
}

.notify-dialog__head h2 {
  margin: 0 32px 4px 0;
  font: 700 19px/1.25 var(--font-display);
}

.notify-dialog__head p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.notify-dialog__x {
  position: absolute;
  top: -4px;
  right: -6px;
}

.notify-dialog__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  margin: 0 -22px;
  padding: 2px 22px 12px;
}

.notify-form {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  gap: 10px 12px;
  align-items: center;
  font-size: 13px;
}

.notify-form > label:not(.notify-form__check) {
  grid-column: 1;
  color: var(--muted);
  font-weight: 600;
}

.notify-form > :not(label):not(.notify-form__sep),
.notify-form > label.notify-form__check {
  grid-column: 2;
}

.notify-form .field-input {
  width: 100%;
  height: 34px;
}

.notify-form__hint {
  display: block;
  margin-top: 4px;
  color: var(--faint);
  font-size: 11.5px;
}

.notify-form__check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--fg);
  font-weight: 500;
}

.notify-form__check input[type="checkbox"] {
  flex: none;
}

.notify-form__quiet {
  flex-wrap: wrap;
  gap: 6px 8px;
}

.notify-form .notify-form__time {
  width: 104px;
  height: 30px;
}

.notify-form__time:disabled {
  opacity: 0.5;
}

.notify-form__quiet small {
  flex-basis: 100%;
  padding-left: 26px;
  color: var(--faint);
  font-size: 11.5px;
}

.notify-form__quiet small.notify-form__bad {
  color: var(--err);
}

.notify-form__warn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--warn-soft);
  color: var(--fg);
  font-size: 12.5px;
}

.notify-form__warn .mdi {
  color: var(--warn);
}

.notify-form__sep {
  grid-column: 1 / -1;
  height: 1px;
  margin: 2px 0;
  background: var(--line);
}

/* the label of the target list sits in the first column like the other labels */
.notify-form > span.notify-targets-label {
  grid-column: 1;
  align-self: start;
  padding-top: 8px;
  color: var(--muted);
  font-weight: 600;
}

.notify-targets {
  border-radius: 10px;
}

/* Same warning frame as .field-input.is-missing in styles/base.css. */
.notify-targets--missing {
  box-shadow: 0 0 0 1.5px var(--warn);
}

.notify-folder-new {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 12px;
}

.notify-preview {
  display: grid;
  gap: 6px;
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 13px;
}

.notify-preview__msg {
  display: block;
  padding: 8px 11px;
  border-radius: 10px;
  background: var(--surface);
  color: var(--fg);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  overflow-wrap: anywhere;
}

.notify-preview small {
  color: var(--faint);
}

.notify-dialog__foot {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin: 0 -22px;
  padding: 12px 22px 16px;
  border-top: 1px solid var(--line);
}

@media (max-width: 560px) {
  .notify-form {
    grid-template-columns: minmax(0, 1fr);
  }

  /* The same selectors as above, so one column wins without !important */
  .notify-form > label:not(.notify-form__check),
  .notify-form > :not(label):not(.notify-form__sep),
  .notify-form > label.notify-form__check {
    grid-column: 1;
  }
}
</style>
