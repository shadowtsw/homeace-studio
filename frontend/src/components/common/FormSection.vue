<template>
  <section
    class="form-section"
    :class="{ 'form-section--flat': isFlat, 'form-section--rows': isRows }"
  >
    <h3 v-if="title" class="form-section__title">{{ title }}</h3>
    <div class="form-section__card">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * A group of fields saved by a button (docs/ui/layout.md → Consistency, "Edit fields"): the heading
 * above, the fields in a card like "Eigenschaften". The card is a two-column grid; every `FormField`
 * takes the full row unless it is `isHalf`, and below a narrow column (520 px of the section, not
 * of the window) everything stands one below the other.
 */
defineProps<{
  title?: string;
  /** In a dialog or popup: the dialog is the card, so no second frame around the fields. */
  isFlat?: boolean;
  /** A card of `SettingsRow` lines (a setting that applies at once): rows, no grid. */
  isRows?: boolean;
}>();
</script>

<style scoped>
.form-section {
  container: form-section / inline-size;
  min-width: 0;
}

.form-section__title {
  margin: 0 0 10px;
  font: 700 var(--font-size-15)/1.2 var(--font-display);
}

.form-section__card {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.form-section--flat .form-section__card {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
}

.form-section--rows .form-section__card {
  display: block;
  padding: 0;
}

@container form-section (max-width: 520px) {
  .form-section__card {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
