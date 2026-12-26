<template>
  <section class="checkup-list">
    <div class="checkup-list__head">
      <button
        class="icon-btn checkup-list__nav-toggle"
        type="button"
        :aria-label="t('nav.open')"
        @click="emit('openNav')"
      >
        <span class="mdi mdi-menu" />
      </button>
      <div>
        <h2>{{ t("checkup.title") }}</h2>
        <div class="checkup-list__subtitle">{{ t("checkup.subtitle") }}</div>
      </div>
    </div>

    <div class="checkup-list__body">
      <p v-if="!checkup.hasLoaded" class="checkup-list__empty">{{ t("checkup.loading") }}</p>

      <template v-else>
        <p v-if="checkup.count === 0" class="checkup-list__fine">
          <span class="mdi mdi-check-circle-outline" />
          <span
            ><b>{{ t("checkup.allFine") }}</b> {{ t("checkup.allFineText") }}</span
          >
        </p>

        <!-- Always all cards, in the same places; without anything to do they fade (like empty
             folders since 0.14.1). -->
        <button
          v-for="card in CHECKUP_CARDS"
          :key="card"
          type="button"
          class="checkup-list__card"
          :class="{
            'checkup-list__card--on': card === checkup.card && isCardShown,
            'checkup-list__card--none': checkup.countOf(card) === 0,
          }"
          :aria-current="card === checkup.card && isCardShown ? 'true' : undefined"
          @click="open(card)"
        >
          <span class="checkup-list__icon" :class="`checkup-list__icon--${card}`">
            <span class="mdi" :class="CHECKUP_CARD_ICON[card]" />
          </span>
          <span class="checkup-list__main">
            <span class="checkup-list__title">
              {{ titleOf(card) }}
              <span v-if="isNew(card)" class="checkup-list__new">{{ t("checkup.new") }}</span>
            </span>
            <small>{{ subOf(card) }}</small>
          </span>
          <span class="checkup-list__count">{{ checkup.countOf(card) }}</span>
        </button>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";

import {
  CHECKUP_BATTERY,
  CHECKUP_CARD_ICON,
  CHECKUP_CARD_NEW_IN,
  CHECKUP_CARDS,
  type CheckupCard,
} from "@/constants/checkup";
import { useBatteryStore } from "@/stores/batteryStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { cardTitleKey, isNewIn } from "@/utils/checkup/cards";

/**
 * The check-up in the list column: one card per kind of finding and the trash. A card's content
 * shows in the detail column (CheckupCardView).
 */
defineProps<{
  /** The detail column shows the card's content right now (not an entry opened from it). */
  isCardShown: boolean;
}>();

const emit = defineEmits<{
  /** A card was picked; the page shows its content in the detail column. */
  openCard: [];
  openNav: [];
}>();

const { t } = useI18n();
const checkup = useCheckupStore();
const battery = useBatteryStore();

function titleOf(card: CheckupCard): string {
  return t(cardTitleKey(card));
}

/** The line under a card; the battery card counts its devices. */
function subOf(card: CheckupCard): string {
  if (card !== CHECKUP_BATTERY) return t(`checkup.cards.${card}`);
  const all = battery.overview?.counts.all ?? 0;
  return t("battery.cardSub", { count: all }, all);
}

function isNew(card: CheckupCard): boolean {
  return isNewIn({ appVersion: __APP_VERSION__, minor: CHECKUP_CARD_NEW_IN[card] });
}

function open(card: CheckupCard): void {
  checkup.pick(card);
  emit("openCard");
}

// Opening the view checks again, so it always shows the current state.
onMounted(() => void checkup.load());
</script>

<style scoped>
.checkup-list {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.checkup-list__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--line);
}

.checkup-list__head h2 {
  margin: 0;
  font: 700 var(--font-size-22)/1.15 var(--font-display);
  letter-spacing: -0.015em;
}

.checkup-list__subtitle {
  margin-top: 3px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.checkup-list__nav-toggle {
  display: none;
}

.checkup-list__body {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 4px;
  overflow: auto;
  padding: 10px 10px 30px;
}

.checkup-list__empty {
  padding: 40px 20px;
  color: var(--muted);
  text-align: center;
}

.checkup-list__fine {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 8px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--ok-soft);
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.checkup-list__fine .mdi {
  color: var(--ok);
  font-size: var(--font-size-18);
}

.checkup-list__fine b {
  color: var(--fg);
}

.checkup-list__card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.checkup-list__card:hover {
  background: var(--surface);
}

.checkup-list__card--on {
  border-color: var(--line-strong);
  background: var(--surface);
}

.checkup-list__card--none .checkup-list__icon,
.checkup-list__card--none .checkup-list__main,
.checkup-list__card--none .checkup-list__count {
  opacity: 0.55;
}

.checkup-list__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-19);
}

.checkup-list__icon--standStill,
.checkup-list__icon--gone,
.checkup-list__icon--failed {
  background: var(--err-soft);
  color: var(--err);
}

.checkup-list__icon--battery,
.checkup-list__icon--unavailable {
  background: var(--warn-soft);
  color: var(--warn);
}

.checkup-list__main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.checkup-list__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-14);
  font-weight: 700;
}

.checkup-list__main small {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.checkup-list__new {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: var(--font-size-10-5);
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.checkup-list__count {
  min-width: 22px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-12);
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 1180px) {
  .checkup-list__nav-toggle {
    display: inline-grid;
  }
}
</style>
