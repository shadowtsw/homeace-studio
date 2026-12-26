<template>
  <span class="thing-face" :class="`thing-face--${kind}`">
    <span class="thing-face__icon" :class="[`${block}__icon`, tone]">
      <AppIcon v-if="kind === 'entry'" :icon="icon" :fallback="fallback" />
      <span v-else class="mdi" :class="fallback" />
    </span>
    <span class="thing-face__main" :class="`${block}__main`">
      <span class="thing-face__name" :class="`${block}__name`"><slot name="name" /></span>
      <span v-if="$slots.sub" class="thing-face__sub" :class="`${block}__sub`">
        <slot name="sub" />
      </span>
      <slot name="below" />
    </span>
    <span
      v-if="state !== undefined"
      class="thing-face__state"
      :class="[
        `${block}__state`,
        { 'thing-face__state--off': isStateOff, 'thing-face__state--phone': isStateDroppedOnPhone },
      ]"
      >{{ state }}</span
    >
  </span>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";

/**
 * How a thing looks as one row: a tile with its symbol, the name, a second line, and for an entity
 * its state on the right (0.17.1, Fund 52). The normal list (`EntryListRow`, `EntityListRow`), the
 * fill list (`FillListRow`) and the entity picker (`EntityPickerRow`) all use it, so they cannot
 * drift apart. What a row does (tick, menu, drag, click) stays with the row.
 *
 * - `entry`: the symbol in the color of its kind with its own icon ("Skript · Terrasse").
 * - `entity`: the grey symbol of its domain ("Lampe · Terrasse", state on the right).
 *
 * `block` is the BEM name of the row that hosts it; the parts also carry `<block>__icon`, `__main`,
 * `__name`, `__sub` and `__state`, so the row can still pick them (colors, tests, click robots).
 */
defineProps<{
  kind: "entry" | "entity";
  block: string;
  /** An entry's own HA icon; the fallback shows when it has none. */
  icon?: string | null;
  /** MDI class of the symbol: the kind's for an entry, the domain's for an entity. */
  fallback: string;
  /** Entry: the class that colors the symbol by kind ("kind-script"). */
  tone?: string;
  /** Entity: the state text on the right; leave out for none. */
  state?: string;
  /** Entity: the state is "unavailable" and shows in the warning color. */
  isStateOff?: boolean;
  /** Entity: phones give the state up for the name (the list); a picker keeps it. */
  isStateDroppedOnPhone?: boolean;
}>();
</script>

<style scoped>
.thing-face {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.thing-face--entry {
  --face-icon-size: 32px;
  --face-icon-font: 18px;
}

.thing-face--entity {
  --face-icon-size: 28px;
  --face-icon-font: 16px;
}

.thing-face__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--face-icon-size);
  height: var(--face-icon-size);
  border-radius: 8px;
  font-size: var(--face-icon-font);
}

/* An entity's symbol is grey; an entry's takes the color of its kind (class `kind-*`) */
.thing-face--entity .thing-face__icon {
  background: var(--sunken);
  color: var(--muted);
}

.thing-face__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Only the name shortens; the marks after it stay visible */
.thing-face__name {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
}

.thing-face--entity .thing-face__name {
  font-size: var(--font-size-13-5);
}

.thing-face__sub {
  overflow: hidden;
  color: var(--faint);
  font-size: var(--font-size-12);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.thing-face__state {
  flex: none;
  max-width: 35%;
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-12);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.thing-face__state--off {
  color: var(--warn);
}

/* Phones: the state gives way to the name */
@media (max-width: 820px) {
  .thing-face__state--phone {
    display: none;
  }
}
</style>
