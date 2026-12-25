<template>
  <article
    class="battery-card"
    :class="{
      'battery-card--silent': device.isWatched && device.isSilent,
      'battery-card--unwatched': !device.isWatched,
    }"
  >
    <div class="battery-card__top">
      <span class="battery-card__icon" :class="`battery-card__icon--${level}`">
        <span class="mdi" :class="DEVICE_TYPE_ICON[device.deviceType]" />
      </span>
      <span class="battery-card__name">
        <b>{{ device.name }}</b>
        <small>
          {{
            [device.areaName, t(`battery.deviceTypes.${device.deviceType}`)]
              .filter(Boolean)
              .join(" · ")
          }}<span v-if="device.model" class="battery-card__model"> · {{ device.model }}</span>
        </small>
      </span>
      <BatteryTypeControl :device="device" />
      <span class="battery-card__meter">
        <template v-if="device.percent !== null">
          <span class="battery-card__bar">
            <i
              :class="`battery-card__fill--${device.isSilent ? 'old' : level}`"
              :style="{ width: `${device.percent}%` }"
            />
          </span>
          <span
            class="battery-card__pct"
            :class="`battery-card__pct--${device.isSilent ? 'old' : level}`"
          >
            {{ t("common.percent", { value: device.percent }) }}
          </span>
        </template>
        <span
          v-else
          class="battery-card__flag"
          :class="{
            'battery-card__flag--low': device.reportsLow === true,
            'battery-card__flag--unknown': device.reportsLow === null,
          }"
        >
          {{ flagText }}
        </span>
      </span>
    </div>

    <!-- Left out: why, and the way back; no alarm colours -->
    <div v-if="!device.isWatched" class="battery-card__bottom">
      <span>{{ unwatchedWhy }}</span>
      <span class="battery-card__spacer" />
      <button
        class="btn btn--sm"
        type="button"
        :disabled="isSaving"
        :aria-busy="isSaving"
        @click="setWatch(true)"
      >
        <span class="mdi mdi-eye-outline" />{{ t("battery.watchAgain") }}
      </button>
    </div>

    <div v-else class="battery-card__bottom">
      <template v-if="device.isSilent">
        <span class="battery-card__alert">
          <span class="mdi mdi-signal-off" />{{ silentText }}
        </span>
        <span>{{ t("battery.probablyOld") }} · {{ silentWhy(device) }}</span>
      </template>
      <span v-else>{{ reportedText }}</span>
      <span class="battery-card__spacer" />
      <button
        class="icon-btn battery-card__unwatch"
        type="button"
        :title="t('battery.unwatch')"
        :aria-label="t('battery.unwatch')"
        :disabled="isSaving"
        :aria-busy="isSaving"
        @click="setWatch(false)"
      >
        <span class="mdi mdi-eye-off-outline" />
      </button>
      <button
        v-if="device.usedBy.length"
        class="battery-card__uses"
        type="button"
        :aria-expanded="isOpen"
        @click="battery.toggleUses(device.deviceId)"
      >
        <span class="mdi mdi-robot-outline" />
        {{ t("battery.usedBy", { count: device.usedBy.length }, device.usedBy.length) }}
        <span class="mdi" :class="isOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" />
      </button>
      <span v-else class="battery-card__uses battery-card__uses--none">{{
        t("battery.unused")
      }}</span>
    </div>

    <div v-if="isOpen" class="battery-card__users">
      <button
        v-for="user in device.usedBy"
        :key="user.entityId"
        class="battery-card__user"
        type="button"
        @click="emit('open', user.entityId)"
      >
        <span class="mdi" :class="ENTRY_KIND_ICON[user.kind]" />{{ user.name }}
      </button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { useBatteryTexts } from "@/composables/battery/useBatteryTexts";
import { DEVICE_TYPE_ICON } from "@/constants/battery";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import type { BatteryDevice } from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { hoursSince, levelOf, silentHours } from "@/utils/battery/batteryView";
import { relativeTime } from "@/utils/runs/relativeTime";

import BatteryTypeControl from "./BatteryTypeControl.vue";

const MINUTE_MS = 60_000;

/** One device with a battery: level, last report, battery type, and who uses it. */
const props = defineProps<{ device: BatteryDevice }>();
const emit = defineEmits<{ open: [entityId: string] }>();

const { t, locale } = useI18n();
const battery = useBatteryStore();
const toasts = useToastStore();
const messages = useMessagesStore();
const { durationText, silentWhy } = useBatteryTexts();

const level = computed(() =>
  levelOf({ device: props.device, lowPercent: battery.overview?.settings.lowPercent ?? 30 }),
);
const isOpen = computed(() => battery.openUses.has(props.device.deviceId));
const flagText = computed(() => {
  if (props.device.reportsLow === true) return t("battery.low");
  return props.device.reportsLow === false ? t("battery.fine") : t("battery.unknown");
});
const isSaving = ref(false);
const unwatchedWhy = computed(() =>
  props.device.isPhone && battery.overview?.settings.watch[props.device.deviceId] === undefined
    ? t("battery.phoneNote")
    : t("battery.unwatchedByYou"),
);

async function setWatch(watch: boolean): Promise<void> {
  isSaving.value = true;
  try {
    await battery.saveWatch({ deviceId: props.device.deviceId, watch });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isSaving.value = false;
  }
}

const silentText = computed(() => {
  const since = props.device.unavailableSince;
  if (since) {
    return t("battery.unreachable", {
      since: durationText(hoursSince({ iso: since, now: Date.now() })),
    });
  }
  const hours = silentHours({ device: props.device, now: Date.now() });
  return hours === null
    ? t("battery.noSignAtAll")
    : t("battery.noSign", { since: durationText(hours) });
});
const reportedText = computed(() => {
  const at = props.device.lastReportedAt;
  if (at && Date.now() - Date.parse(at) < MINUTE_MS) return t("battery.lastReportedJustNow");
  return props.device.lastReportedAt
    ? t("battery.lastReported", {
        when: relativeTime({
          iso: props.device.lastReportedAt,
          now: new Date(),
          locale: locale.value,
        }),
      })
    : t("battery.noSignAtAll");
});
</script>

<style scoped>
.battery-card {
  display: grid;
  gap: 8px;
  padding: 11px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.battery-card--silent {
  border-color: color-mix(in srgb, var(--err) 45%, var(--line));
}

/* Left out: faded like the empty check-up cards, still readable */
.battery-card--unwatched {
  background: var(--sunken);
}

.battery-card--unwatched .battery-card__top {
  opacity: 0.6;
}

.battery-card__unwatch {
  width: 28px;
  height: 28px;
  color: var(--muted);
}

.battery-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.battery-card__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-19);
}

.battery-card__icon--low {
  background: var(--warn-soft);
  color: var(--warn);
}

.battery-card__icon--crit {
  background: var(--err-soft);
  color: var(--err);
}

.battery-card__name {
  display: grid;
  flex: 1 1 180px;
  gap: 2px;
  min-width: 0;
}

.battery-card__name b {
  overflow: hidden;
  font-size: var(--font-size-14);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.battery-card__name small {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-12);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.battery-card__meter {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 140px;
}

.battery-card__bar {
  position: relative;
  overflow: hidden;
  width: 90px;
  height: 10px;
  border-radius: 999px;
  background: var(--sunken);
}

.battery-card__bar i {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 999px;
  background: var(--ok);
}

.battery-card__bar i.battery-card__fill--low {
  background: var(--warn);
}

.battery-card__bar i.battery-card__fill--crit {
  background: var(--err);
}

.battery-card__bar i.battery-card__fill--old {
  background: var(--faint);
}

.battery-card__pct {
  min-width: 42px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.battery-card__pct--low {
  color: var(--warn);
}

.battery-card__pct--crit {
  color: var(--err);
}

.battery-card__pct--old {
  color: var(--faint);
  text-decoration: line-through;
}

.battery-card__flag {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ok-soft);
  color: var(--ok);
  font-size: var(--font-size-12);
  font-weight: 700;
}

.battery-card__flag--low {
  background: var(--err-soft);
  color: var(--err);
}

/* No value (e.g. unreachable): neither "fine" green nor alarm red */
.battery-card__flag--unknown {
  background: var(--sunken);
  color: var(--muted);
}

.battery-card__bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding-left: 46px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.battery-card__alert {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--err);
  font-weight: 600;
}

.battery-card__spacer {
  flex: 1;
}

.battery-card__uses {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-12-5);
  font-weight: 600;
  cursor: pointer;
}

.battery-card__uses--none {
  border-style: dashed;
  color: var(--faint);
  cursor: default;
}

.battery-card__users {
  display: grid;
  gap: 4px;
  padding-left: 46px;
}

.battery-card__user {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-13);
  text-align: left;
  cursor: pointer;
}

.battery-card__user:hover {
  background: var(--hover);
}

@media (max-width: 640px) {
  .battery-card__bottom,
  .battery-card__users {
    padding-left: 0;
  }
}
</style>
