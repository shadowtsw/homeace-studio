<template>
  <div class="notify-targets" role="group" :aria-labelledby="labelledBy">
    <label
      v-for="row in rows"
      :key="row.key"
      class="notify-targets__row"
      :class="{ 'is-covered': row.isCovered, 'notify-targets__row--gap': row.isFirstOther }"
    >
      <input
        type="checkbox"
        :checked="row.isCovered || chosen.includes(row.key)"
        :disabled="row.isCovered"
        @change="toggle(row.key, ($event.target as HTMLInputElement).checked)"
      />
      <span class="notify-targets__name">{{ row.label }}</span>
      <small v-if="row.note" class="notify-targets__note">{{ row.note }}</small>
    </label>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useNotifyTargets } from "@/composables/battery/useNotifyTargets";
import type { NotifyChoice } from "@/services/batteryService";
import { isPhoneService, targetKey } from "@/utils/battery/batteryNotify";

/**
 * Where battery messages go, ticked in a list: each phone, "Alle Handys" (covers the phones, also
 * new ones: they show ticked and greyed out), then HA's notification and other services. The model
 * holds the target keys (`targetKey`).
 */
const props = defineProps<{
  choices: readonly NotifyChoice[];
  /** The id of the text that names the list. */
  labelledBy?: string;
}>();

const chosen = defineModel<string[]>({ required: true });

const { t } = useI18n();
const { targetLabel } = useNotifyTargets();

const ALL_PHONES = "allPhones";

type Row = {
  key: string;
  label: string;
  note: string;
  isCovered: boolean;
  isFirstOther: boolean;
};

const rows = computed<Row[]>(() => {
  const hasAllPhones = chosen.value.includes(ALL_PHONES);
  const phones = props.choices.filter((choice) => isPhoneService(choice.target));
  const allPhones = props.choices.filter((choice) => choice.target.kind === "allPhones");
  const others = props.choices.filter(
    (choice) => !isPhoneService(choice.target) && choice.target.kind !== "allPhones",
  );
  const row = (choice: NotifyChoice, index: number, isOther: boolean): Row => ({
    key: targetKey(choice.target),
    label: targetLabel(choice),
    note: choice.target.kind === "allPhones" ? t("battery.notify.allPhonesNote") : "",
    isCovered: hasAllPhones && isPhoneService(choice.target),
    isFirstOther: isOther && index === 0 && phones.length + allPhones.length > 0,
  });
  return [
    ...phones.map((choice, index) => row(choice, index, false)),
    ...allPhones.map((choice, index) => row(choice, index, false)),
    ...others.map((choice, index) => row(choice, index, true)),
  ];
});

/** The keys of the single phones; "Alle Handys" covers them, so they are no own targets then. */
const phoneKeys = computed(
  () =>
    new Set(
      props.choices
        .filter((choice) => isPhoneService(choice.target))
        .map((choice) => targetKey(choice.target)),
    ),
);

function toggle(key: string, isChecked: boolean): void {
  const next = chosen.value.filter((item) => item !== key);
  if (isChecked) next.push(key);
  chosen.value = next.includes(ALL_PHONES)
    ? next.filter((item) => !phoneKeys.value.has(item))
    : next;
}
</script>

<style scoped>
.notify-targets {
  display: grid;
  gap: 2px;
  padding: 4px 6px;
  border: 1px solid var(--line-strong);
  border-radius: 9px;
  background: var(--surface-2);
}

.notify-targets__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 0 4px;
  border-radius: 6px;
  cursor: pointer;
}

.notify-targets__row:hover {
  background: var(--hover);
}

.notify-targets__row.is-covered {
  opacity: 0.5;
  cursor: default;
}

.notify-targets__row--gap {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--line);
  border-radius: 0 0 6px 6px;
}

.notify-targets__name {
  min-width: 0;
}

.notify-targets__note {
  margin-left: auto;
  color: var(--faint);
  font-size: var(--font-size-11-5);
}
</style>
