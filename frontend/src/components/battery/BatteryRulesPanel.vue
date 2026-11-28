<template>
  <section class="battery-rules">
    <label class="battery-rules__low">
      <span>{{ t("battery.lowLabel") }}</span>
      <select
        class="field-input"
        :value="draft.lowPercent"
        @change="setLow(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="percent in lowChoices" :key="percent" :value="percent">
          {{ t("battery.quick.weak", { percent }) }}
        </option>
      </select>
      <SaveStatusMark :state="marks.markOf('low')" />
    </label>

    <h3>
      {{ t("battery.rulesTitle") }}
      <small>{{ summary }}</small>
    </h3>
    <p class="battery-rules__note">{{ t("battery.rulesNote") }}</p>

    <div v-for="(rule, index) in draft.rules" :key="index" class="battery-rule">
      <span class="battery-rule__when">{{ t("battery.when") }}</span>
      <select
        class="field-input"
        :value="rule.field"
        :aria-label="t('battery.fieldLabel')"
        @change="setField(index, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="field in FIELDS" :key="field" :value="field">
          {{ t(`battery.fields.${field}`) }}
        </option>
      </select>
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
      <select
        v-else
        class="field-input"
        :value="rule.value"
        :aria-label="t('battery.valueLabel')"
        @change="setRule(index, { value: ($event.target as HTMLSelectElement).value })"
      >
        <option v-for="choice in valuesFor(rule.field)" :key="choice.id" :value="choice.id">
          {{ choice.name }}
        </option>
      </select>
      <span class="battery-rule__arrow">{{ t("battery.arrow") }}</span>
      <select
        class="field-input"
        :value="rule.hours"
        :aria-label="t('battery.hoursLabel')"
        @change="setRule(index, { hours: Number(($event.target as HTMLSelectElement).value) })"
      >
        <option v-for="hours in SILENT_HOURS" :key="hours" :value="hours">
          {{ t("battery.from", { duration: durationText(hours) }) }}
        </option>
      </select>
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
      <select
        class="field-input"
        :value="draft.restHours"
        :aria-label="t('battery.hoursLabel')"
        @change="setRest(Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="hours in SILENT_HOURS" :key="hours" :value="hours">
          {{ t("battery.from", { duration: durationText(hours) }) }}
        </option>
      </select>
      <SaveStatusMark :state="marks.markOf('rest')" />
    </div>

    <button
      class="btn btn--sm battery-rules__add"
      type="button"
      :disabled="draft.rules.length >= MAX_RULES"
      @click="addRule"
    >
      <span class="mdi mdi-plus" />{{ t("battery.addRule") }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SaveStatusMark from "@/components/common/SaveStatusMark.vue";
import { useBatteryTexts } from "@/composables/battery/useBatteryTexts";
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
  font-size: 13px;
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
  font-size: 13.5px;
}

.battery-rules h3 small {
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 500;
}

.battery-rules__note {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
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
  font-size: 12.5px;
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
  font-size: 12px;
}

.battery-rule--rest {
  background: transparent;
}

.battery-rules__add {
  justify-self: start;
}
</style>
