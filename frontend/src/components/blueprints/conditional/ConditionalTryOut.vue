<template>
  <div class="conditional-try" :class="{ 'conditional-try--on': isOn }" data-conditional-try>
    <label class="conditional-try__head">
      <span class="mdi mdi-flask-outline conditional-try__icon" />
      {{ t("blueprints.conditional.tryOut") }}
      <SwitchToggle
        :model-value="isOn"
        :label="t('blueprints.conditional.tryOut')"
        data-conditional-try-switch
        @update:model-value="(value) => emit('update:isOn', value)"
      />
      <small>{{
        isOn ? t("blueprints.conditional.tryOutOn") : t("blueprints.conditional.tryOutOff")
      }}</small>
    </label>

    <template v-if="isOn">
      <div class="conditional-try__fields">
        <label v-if="needs.presence" class="conditional-try__field">
          <span>{{ t("blueprints.conditional.demoSomeone") }}</span>
          <SwitchToggle
            :model-value="demo.isSomeone"
            :label="t('blueprints.conditional.demoSomeone')"
            data-conditional-demo="presence"
            @update:model-value="(isSomeone) => set({ isSomeone })"
          />
        </label>
        <label v-if="needs.sun" class="conditional-try__field">
          <span>{{ t("blueprints.conditional.demoSunDown") }}</span>
          <SwitchToggle
            :model-value="demo.isSunDown"
            :label="t('blueprints.conditional.demoSunDown')"
            data-conditional-demo="sun"
            @update:model-value="(isSunDown) => set({ isSunDown })"
          />
        </label>
        <label v-if="needs.time" class="conditional-try__field">
          <span>{{ t("blueprints.conditional.demoNow") }}</span>
          <input
            class="field-input conditional-try__time"
            type="time"
            :value="demo.clock"
            data-conditional-demo="time"
            @input="(event) => set({ clock: inputOf(event) || demo.clock })"
          />
        </label>
        <label v-for="id in needs.onOff" :key="`o:${id}`" class="conditional-try__field">
          <span>{{ nameOf(id) }}</span>
          <SwitchToggle
            :model-value="demoOnOff(demo, states, id)"
            :label="nameOf(id)"
            :data-conditional-demo="`onOff:${id}`"
            @update:model-value="(isOn) => set({ onOff: { ...demo.onOff, [id]: isOn } })"
          />
        </label>
        <label v-for="id in needs.numbers" :key="`n:${id}`" class="conditional-try__field">
          <span>{{ nameOf(id) }}</span>
          <input
            class="field-input conditional-try__number"
            type="number"
            step="any"
            :value="demoNumber(demo, states, id)"
            :data-conditional-demo="`number:${id}`"
            @input="(event) => set({ numbers: { ...demo.numbers, [id]: inputOf(event) } })"
          />
        </label>
        <span v-if="!hasFields" class="conditional-try__none">
          {{ t("blueprints.conditional.demoNone") }}
        </span>
      </div>
      <p class="conditional-try__result" data-conditional-result>
        <span>{{ t("blueprints.conditional.result") }}</span>
        <b>{{ resultText }}</b>
        <small>{{
          winner < 0
            ? t("blueprints.conditional.resultOtherwise")
            : t("blueprints.conditional.resultRow", { row: winner + 1 })
        }}</small>
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import type { EntityOption } from "@/types/editor";
import {
  demoNumber,
  demoOnOff,
  type demoNeeds,
  type TryOutDemo,
} from "@/utils/blueprints/conditionalValues";

/**
 * "Ausprobieren" below the rows (owner's idea, 01.12.): demo fields for what the rows ask, the
 * result jumps at once and the winning row lights up. Off while the rows are built; nothing in HA
 * is switched.
 */
const props = defineProps<{
  isOn: boolean;
  demo: TryOutDemo;
  needs: ReturnType<typeof demoNeeds>;
  states: Record<string, string>;
  entities: Map<string, EntityOption>;
  winner: number;
  resultText: string;
}>();

const emit = defineEmits<{
  "update:isOn": [isOn: boolean];
  "update:demo": [demo: TryOutDemo];
}>();

const { t } = useI18n();

const hasFields = computed(
  () =>
    props.needs.presence ||
    props.needs.sun ||
    props.needs.time ||
    props.needs.onOff.length > 0 ||
    props.needs.numbers.length > 0,
);

const nameOf = (id: string): string => props.entities.get(id)?.name ?? id;
const inputOf = (event: Event): string => (event.target as HTMLInputElement).value;

function set(change: Partial<TryOutDemo>): void {
  emit("update:demo", { ...props.demo, ...change });
}
</script>

<style scoped>
.conditional-try {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--sunken);
}

.conditional-try__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--fg);
  font: 700 var(--font-size-13)/1.2 var(--font-display);
  cursor: pointer;
}

.conditional-try__icon {
  color: var(--accent);
  font-size: var(--font-size-17);
}

.conditional-try__head small {
  color: var(--muted);
  font: 500 var(--font-size-11-5)/1.3 var(--font-body, inherit);
}

.conditional-try__fields {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
}

.conditional-try__field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-13);
}

.conditional-try__time {
  width: 8em;
  height: 28px;
}

.conditional-try__number {
  width: 6.5em;
  height: 28px;
}

.conditional-try__none {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.conditional-try__result {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: var(--font-size-15);
}

.conditional-try__result small {
  color: var(--muted);
  font-size: var(--font-size-12);
}
</style>
