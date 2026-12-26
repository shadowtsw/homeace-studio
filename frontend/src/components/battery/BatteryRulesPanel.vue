<template>
  <section class="battery-rules">
    <label class="battery-rules__low">
      <span>{{ t("battery.lowLabel") }}</span>
      <SelectField
        :model-value="draft.lowPercent"
        :options="
          lowChoices.map((percent) => ({
            value: percent,
            label: t('battery.quick.weak', { percent }),
          }))
        "
        @update:model-value="(percent) => setLow(String(percent))"
      />
      <SaveStatusMark :state="marks.markOf('low')" />
    </label>

    <h3>
      {{ t("battery.rulesTitle") }}
      <small>{{ summary }}</small>
    </h3>
    <p class="battery-rules__note">{{ t("battery.rulesNote") }}</p>

    <div v-for="(rule, index) in draft.rules" :key="index" class="battery-rule">
      <span class="battery-rule__when">{{ t("battery.when") }}</span>
      <SelectField
        :model-value="rule.field"
        :options="FIELDS.map((field) => ({ value: field, label: t(`battery.fields.${field}`) }))"
        :aria-label="t('battery.fieldLabel')"
        @update:model-value="(field) => setField(index, field)"
      />
      <!-- "Name enthält": typed text, counted live, saved when the field is left or Enter -->
      <input
        v-if="rule.field === 'name'"
        class="field-input battery-rule__text"
        :value="rule.value"
        :placeholder="t('battery.namePlaceholder')"
        :aria-label="t('battery.valueLabel')"
        :maxlength="MAX_RULE_TEXT"
        autocomplete="off"
        @input="setText(index, ($event.target as HTMLInputElement).value)"
        @change="saveText(index)"
      />
      <SelectField
        v-else
        :model-value="rule.value"
        :options="valuesFor(rule.field).map((choice) => ({ value: choice.id, label: choice.name }))"
        :aria-label="t('battery.valueLabel')"
        @update:model-value="(value) => setRule(index, { value })"
      />
      <span class="battery-rule__arrow">{{ t("battery.arrow") }}</span>
      <SelectField
        :model-value="rule.hours"
        :options="
          SILENT_HOURS.map((hours) => ({
            value: hours,
            label: t('battery.from', { duration: durationText(hours) }),
          }))
        "
        :aria-label="t('battery.hoursLabel')"
        @update:model-value="(hours) => setRule(index, { hours })"
      />
      <span class="battery-rule__hits">
        {{ t("battery.hits", { count: hitsOf(rule) }, hitsOf(rule)) }}
      </span>
      <SaveStatusMark :state="marks.markOf(`rule-${index}`)" />
      <button
        class="icon-btn"
        type="button"
        :aria-label="t('battery.deleteRule')"
        :title="t('battery.deleteRule')"
        @click="removeRule(index)"
      >
        <span class="mdi mdi-delete-outline" />
      </button>
    </div>

    <div class="battery-rule battery-rule--rest">
      <span class="battery-rule__when">{{ t("battery.others") }}</span>
      <span class="battery-rule__arrow">{{ t("battery.arrow") }}</span>
      <SelectField
        :model-value="draft.restHours"
        :options="
          SILENT_HOURS.map((hours) => ({
            value: hours,
            label: t('battery.from', { duration: durationText(hours) }),
          }))
        "
        :aria-label="t('battery.hoursLabel')"
        @update:model-value="setRest"
      />
      <SaveStatusMark :state="marks.markOf('rest')" />
    </div>

    <div class="battery-rules__add-row">
      <button
        class="btn btn--sm battery-rules__add"
        :class="{ 'btn--dimmed': rulesBlocked.isBlocked.value }"
        type="button"
        :aria-disabled="rulesBlocked.isBlocked.value || undefined"
        :title="rulesBlocked.reason.value ?? undefined"
        @click="rulesBlocked.run(addRule)"
      >
        <span class="mdi mdi-plus" />{{ t("battery.addRule") }}
      </button>
      <MissingNote :labels="[]" :reason="rulesBlocked.shown.value" data-blocked-reason />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import SaveStatusMark from "@/components/common/SaveStatusMark.vue";
import SelectField from "@/components/common/SelectField.vue";
import { useBatteryTexts } from "@/composables/battery/useBatteryTexts";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useSaveMarks } from "@/composables/useSaveMarks";
import type {
  BatteryRule,
  BatteryRuleField,
  BatterySettingsInput,
} from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { LOW_PERCENT_CHOICES, SILENT_HOURS } from "@/utils/battery/batteryView";

const FIELDS: BatteryRuleField[] = ["label", "deviceType", "area", "name"];
/** As in the backend. */
const MAX_RULES = 20;
const MAX_RULE_TEXT = 64;
const DEFAULT_RULE_HOURS = 24;

/**
 * "schwach ab" and the rules for silent devices, once for the whole home. Every change is saved at
 * once; the backend checks it again.
 */
const { t } = useI18n();
const battery = useBatteryStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const marks = useSaveMarks();
const { durationText } = useBatteryTexts();

const fromStore = (): BatterySettingsInput => ({
  lowPercent: battery.overview?.settings.lowPercent ?? 30,
  restHours: battery.overview?.settings.restHours ?? 72,
  rules: (battery.overview?.settings.rules ?? []).map((rule) => ({ ...rule })),
});
const draft = ref<BatterySettingsInput>(fromStore());
/** "Regel" at the limit: dimmed, a click says why (Fund 19). */
const rulesBlocked = useBlockedReason(() =>
  draft.value.rules.length >= MAX_RULES ? t("battery.rulesFull", { count: MAX_RULES }) : null,
);
watch(
  () => battery.overview?.settings,
  () => (draft.value = fromStore()),
);

const lowChoices = computed(() =>
  [...new Set([...LOW_PERCENT_CHOICES, draft.value.lowPercent])].sort((a, b) => a - b),
);
const summary = computed(() =>
  t(
    "battery.rulesSummary",
    { count: draft.value.rules.length, rest: durationText(draft.value.restHours) },
    draft.value.rules.length,
  ),
);

function valuesFor(field: BatteryRuleField): { id: string; name: string }[] {
  const choices = battery.overview?.choices;
  if (field === "label") return choices?.labels ?? [];
  if (field === "area") return choices?.areas ?? [];
  return (choices?.deviceTypes ?? []).map((type) => ({
    id: type,
    name: t(`battery.deviceTypes.${type}`),
  }));
}

function hitsOf(rule: BatteryRule): number {
  const labelName = valuesFor("label").find((label) => label.id === rule.value)?.name;
  const text = rule.value.trim().toLowerCase();
  return battery.devices.filter((device) => {
    if (rule.field === "label") return labelName !== undefined && device.labels.includes(labelName);
    if (rule.field === "area") return device.areaId === rule.value;
    if (rule.field === "name") return text !== "" && device.name.toLowerCase().includes(text);
    return device.deviceType === rule.value;
  }).length;
}

/** Every change saves at once; the mark next to the changed field shows it (useSaveMarks). */
async function save(where: string): Promise<void> {
  try {
    await marks.track(where, () => battery.saveSettings(draft.value));
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
    draft.value = fromStore();
  }
}

function setLow(value: string): void {
  draft.value.lowPercent = Number(value);
  void save("low");
}

function setRest(hours: number): void {
  draft.value.restHours = hours;
  void save("rest");
}

function setRule(index: number, change: Partial<BatteryRule>): void {
  const rule = draft.value.rules[index];
  if (!rule) return;
  draft.value.rules[index] = { ...rule, ...change };
  void save(`rule-${index}`);
}

function setField(index: number, value: string): void {
  const field = FIELDS.find((candidate) => candidate === value) ?? "deviceType";
  const rule = draft.value.rules[index];
  // "Name enthält" waits for its text: an empty rule would be dropped by the backend
  if (field === "name" && rule) {
    draft.value.rules[index] = { ...rule, field, value: "" };
    return;
  }
  setRule(index, { field, value: valuesFor(field)[0]?.id ?? "" });
}

/** Typing: the hits follow at once, saving waits for the field to be left. */
function setText(index: number, value: string): void {
  const rule = draft.value.rules[index];
  if (rule) draft.value.rules[index] = { ...rule, value };
}

function saveText(index: number): void {
  const rule = draft.value.rules[index];
  if (!rule) return;
  const value = rule.value.trim();
  if (!value) return;
  setRule(index, { value });
}

/** A new rule on the first field that has something to choose. */
function addRule(): void {
  const field = FIELDS.find((candidate) => valuesFor(candidate).length > 0);
  if (!field) return;
  draft.value.rules.push({
    field,
    value: valuesFor(field)[0]?.id ?? "",
    hours: DEFAULT_RULE_HOURS,
  });
  void save(`rule-${draft.value.rules.length - 1}`);
}

function removeRule(index: number): void {
  draft.value.rules.splice(index, 1);
  void save("rest");
}
</script>

<style scoped>
.battery-rules {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
  font-size: var(--font-size-13);
}

.battery-rules__low {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.battery-rules h3 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 6px 0 0;
  font-size: var(--font-size-13-5);
}

.battery-rules h3 small {
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 500;
}

.battery-rules__note {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.battery-rule {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 6px 8px;
  border-radius: 9px;
  background: var(--surface);
}

.battery-rule .field-input,
.battery-rules__low .field-input {
  width: auto;
  height: 30px;
  font-size: var(--font-size-12-5);
}

.battery-rule .battery-rule__text {
  width: 150px;
  min-width: 0;
}

.battery-rule__when {
  min-width: 46px;
  font-weight: 600;
}

.battery-rule__arrow,
.battery-rule__hits {
  color: var(--muted);
}

.battery-rule__hits {
  margin-left: auto;
  font-size: var(--font-size-12);
}

.battery-rule--rest {
  background: transparent;
}

.battery-rules__add-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  justify-self: start;
}
</style>
