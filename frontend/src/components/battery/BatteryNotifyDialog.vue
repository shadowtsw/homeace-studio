<template>
  <Teleport to="body">
    <!-- The app's dialog frame with a fixed size (owner rule: rows that come and go only change
         what scrolls); labels above, switches as rows with the text left (docs/ui/layout.md →
         "Edit fields", "Dialog size") -->
    <DialogFrame
      :title="t('battery.notify.title')"
      is-fixed-height
      @close="!isBusy && emit('close')"
      @submit="create"
    >
      <p class="notify-dialog__sub">{{ t("battery.notify.sub") }}</p>

      <FormSection class="notify-form" is-flat>
        <FormField v-slot="{ id }" :label="t('battery.notify.percentLabel')" is-half>
          <SelectField
            :id="id"
            ref="first"
            v-model="percent"
            :options="
              percentChoices.map((value) => ({
                value,
                label: t('battery.notify.percent', { percent: value }),
              }))
            "
          />
        </FormField>
        <FormField v-slot="{ id }" :label="t('battery.notify.scopeLabel')" is-half>
          <SelectField
            :id="id"
            v-model="scope"
            :options="
              SCOPES.map((option) => ({
                value: option,
                label: t(`battery.notify.scopes.${option}`),
              }))
            "
          />
        </FormField>

        <FormField :id="ids.target" :label="t('battery.notify.targetLabel')" is-required is-group>
          <div
            ref="targetsBox"
            class="notify-targets"
            :class="{ 'notify-targets--missing': required.isMarked('targets') }"
          >
            <NotifyTargetList
              v-model="targetKeys"
              :choices="choices"
              :labelled-by="`${ids.target}-label`"
            />
          </div>
        </FormField>

        <FormField
          v-slot="{ field }"
          :label="t('battery.notify.messageLabel')"
          :hint="t('battery.notify.tokensHint', { list: tokenList })"
        >
          <input
            v-bind="field"
            v-model="message"
            class="field-input"
            :maxlength="MESSAGE_MAX_LENGTH"
            autocomplete="off"
          />
        </FormField>

        <SettingsRow class="notify-form__row" :title="t('battery.notify.silent')">
          <SwitchToggle v-model="silent" :label="t('battery.notify.silent')" />
        </SettingsRow>

        <FormField v-slot="{ id }" :label="t('battery.notify.repeatLabel')" is-half>
          <SelectField
            :id="id"
            v-model="repeat"
            :options="
              NOTIFY_REPEAT.map((option) => ({
                value: option,
                label: t(`battery.notify.repeats.${option}`),
              }))
            "
          />
        </FormField>
        <FormField
          v-if="repeat === 'every'"
          v-slot="{ id }"
          :label="t('battery.notify.everyLabel')"
          is-half
        >
          <SelectField
            :id="id"
            v-model="everyHours"
            :options="
              NOTIFY_EVERY_HOURS.map((hours) => ({
                value: hours,
                label: t('battery.notify.every', { count: hours }, hours),
              }))
            "
          />
        </FormField>

        <SettingsRow
          v-if="repeat === 'once' && steps.length > 0"
          class="notify-form__row"
          :title="t('battery.notify.again', { steps: stepsText })"
        >
          <SwitchToggle v-model="again" :label="t('battery.notify.again', { steps: stepsText })" />
        </SettingsRow>

        <SettingsRow class="notify-form__row" :title="t('battery.notify.quietLabel')">
          <template #below>
            <div class="notify-form__quiet">
              <span>{{ t("battery.notify.quietFrom") }}</span>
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
            </div>
            <small class="notify-form__note" :class="{ 'notify-form__bad': !isQuietOk }">
              {{ isQuietOk ? t("battery.notify.quietHint") : t("battery.notify.quietInvalid") }}
            </small>
          </template>
          <SwitchToggle v-model="hasQuiet" :label="t('battery.notify.quietLabel')" />
        </SettingsRow>

        <div v-if="perDay > NOTIFY_WARN_PER_DAY" class="notify-form__warn" role="status">
          <span class="mdi mdi-alert-outline" />
          <span>{{ t("battery.notify.warn", { count: perDay }) }}</span>
        </div>

        <span class="notify-form__sep" />

        <FormField v-slot="{ field }" :label="t('battery.notify.nameLabel')" is-required>
          <input
            v-bind="field"
            ref="nameInput"
            v-model="name"
            class="field-input"
            :class="{ 'is-missing': required.isMarked('name') }"
            :aria-invalid="required.isMarked('name') || undefined"
            :maxlength="NAME_MAX_LENGTH"
            autocomplete="off"
            @input="isNameTouched = true"
          />
        </FormField>

        <FormField v-slot="{ id }" :label="t('battery.notify.folderLabel')">
          <FolderPathField
            :id="id"
            v-model="folder"
            :folders="allCategoryPaths"
            :label="t('battery.notify.folderLabel')"
            :placeholder="t('battery.notify.noFolder')"
          />
        </FormField>
      </FormSection>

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

      <template #buttons>
        <MissingNote :labels="required.openLabels.value" />
        <button class="btn" type="button" :disabled="isBusy" @click="emit('close')">
          {{ t("battery.notify.cancel") }}
        </button>
        <button
          class="btn btn--primary"
          type="submit"
          :class="{ 'btn--dimmed': !canCreate }"
          :disabled="isBusy"
          :aria-disabled="!canCreate || undefined"
          :aria-busy="isBusy"
        >
          <span class="mdi mdi-bell-plus-outline" />{{ t("battery.notify.create") }}
        </button>
      </template>
    </DialogFrame>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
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

import NotifyTargetList from "./NotifyTargetList.vue";

/**
 * "Bei schwacher Batterie benachrichtigen" (dummy Stand 10): sets up a normal HA automation once.
 * "Prüfen alle …" only shows for "bei jeder Prüfung", the other two need no fixed check.
 */
defineProps<{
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
/** The target list is labelled by its field label (FormField makes "<id>-label"). */
const ids = { target: useId() };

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

onMounted(() => first.value?.focus());
</script>

<style scoped>
.notify-dialog__sub {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
}

/* A switch in the form: text left, switch right, without the settings window's frame lines */
.notify-form .notify-form__row {
  grid-column: 1 / -1;
  padding: 2px 0;
  border-top: 0;
}

.notify-form__quiet {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: 6px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.notify-form .notify-form__time {
  width: 104px;
  height: 30px;
}

.notify-form__time:disabled {
  opacity: 0.5;
}

.notify-form__note {
  display: block;
  margin-top: 4px;
  color: var(--faint);
  font-size: var(--font-size-11-5);
}

.notify-form__note.notify-form__bad {
  color: var(--err);
}

.notify-form__warn {
  display: flex;
  grid-column: 1 / -1;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--warn-soft);
  color: var(--fg);
  font-size: var(--font-size-12-5);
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

.notify-targets {
  border-radius: var(--radius-md);
}

/* Same warning frame as .field-input.is-missing in styles/base.css. */
.notify-targets--missing {
  box-shadow: 0 0 0 1.5px var(--warn);
}

.notify-preview {
  display: grid;
  gap: 6px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-13);
}

.notify-preview__msg {
  display: block;
  padding: 8px 11px;
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  overflow-wrap: anywhere;
}

.notify-preview small {
  color: var(--faint);
}
</style>
