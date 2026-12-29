<template>
  <div class="entry-page">
    <AppTopBar :is-live="false" is-name-only />
    <main class="entry-page__main">
      <section class="entry-page__card" aria-labelledby="entryTitle">
        <h1 id="entryTitle" class="entry-page__title">{{ title }}</h1>
        <p class="entry-page__text">{{ text }}</p>
        <slot />
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import AppTopBar from "./AppTopBar.vue";

/**
 * A page HomeAce shows instead of its three columns while it does not open: the bar with only the
 * name and the language, and one card in the middle. The container's login (LoginPage) and
 * "administrators only" inside HA (AdminPage).
 */
defineProps<{ title: string; text: string }>();
</script>

<style scoped>
.entry-page {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background: var(--bg);
}

.entry-page__main {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px 16px 96px;
}

.entry-page__card {
  display: grid;
  gap: 12px;
  width: min(440px, 100%);
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.entry-page__title {
  margin: 0;
  font: 700 var(--font-size-22)/1.2 var(--font-display);
}

.entry-page__text {
  margin: 0;
}
</style>
