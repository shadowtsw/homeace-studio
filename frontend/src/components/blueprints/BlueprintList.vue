<template>
  <section class="blueprint-list">
    <div class="blueprint-list__head">
      <button
        class="icon-btn blueprint-list__nav-toggle"
        type="button"
        :aria-label="t('nav.open')"
        @click="emit('openNav')"
      >
        <span class="mdi mdi-menu" />
      </button>
      <div>
        <h2>{{ t("nav.blueprints") }}</h2>
        <div v-if="blueprints.hasLoaded" class="blueprint-list__subtitle">
          {{
            t("blueprints.list.count", { count: blueprints.rows.length }, blueprints.rows.length)
          }}
          · {{ t("blueprints.list.usedCount", { count: usedCount }, usedCount) }}
        </div>
      </div>
      <!-- A5: a link, a file or a pasted text; opens in the detail column -->
      <button
        class="btn btn--primary blueprint-list__fetch"
        type="button"
        :aria-pressed="importStore.isOpen"
        data-blueprint-fetch
        @click="emit('fetch')"
      >
        <span class="mdi mdi-download-outline" />
        <span class="blueprint-list__fetch-label">{{ t("blueprints.import.title") }}</span>
      </button>
    </div>

    <div class="blueprint-list__body">
      <p v-if="!blueprints.hasLoaded && !blueprints.loadError" class="blueprint-list__empty">
        {{ t("blueprints.list.loading") }}
      </p>
      <p v-else-if="!blueprints.hasLoaded" class="blueprint-list__empty">
        {{ messages.textFor({ error: blueprints.loadError, fallback: t("errors.loadFailed") }) }}
      </p>
      <p v-else-if="blueprints.rows.length === 0" class="blueprint-list__empty">
        {{ t("blueprints.list.none") }}
      </p>

      <template v-for="item in groups" :key="item.group">
        <div
          class="blueprint-list__group"
          :class="{ 'blueprint-list__group--broken': item.group === BLUEPRINT_GROUP.broken }"
        >
          {{ t(`blueprints.list.groups.${item.group}`) }}
        </div>
        <button
          v-for="row in item.rows"
          :key="blueprintKey(row)"
          type="button"
          class="blueprint-list__row"
          :class="{ 'blueprint-list__row--on': isOpen(row) }"
          :aria-current="isOpen(row) ? 'true' : undefined"
          :data-blueprint="blueprintKey(row)"
          :data-ctx="contextKey({ kind: CONTEXT_KIND.blueprint, id: blueprintKey(row) })"
          @click="emit('open', row)"
          @pointerdown="press($event, row)"
          @dragstart.prevent
        >
          <span
            class="blueprint-list__icon"
            :class="isUnusable(row) ? 'blueprint-list__icon--broken' : 'kind-blueprint'"
          >
            <span class="mdi" :class="iconOf(row)" />
          </span>
          <span class="blueprint-list__main">
            <span class="blueprint-list__name">{{ row.name }}</span>
            <small :class="{ 'blueprint-list__sub--broken': isUnusable(row) }">
              {{ subOf(row) }}
            </small>
          </span>
        </button>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, pressToDrag } from "@/composables/dragDrop/useDragSession";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";
import {
  BLUEPRINT_GROUP,
  blueprintIconOf as iconOf,
  blueprintKey,
  groupRows,
  isSameBlueprint,
  isUnusable,
} from "@/utils/blueprints/blueprintList";

/**
 * The blueprints in the list column (0.17 scene A1): grouped by where they come from, each with
 * what it makes and who uses it. The open one shows in the detail column.
 */
const props = defineProps<{
  /** The detail column shows the blueprint right now (not an entry opened from it). */
  isBlueprintShown: boolean;
}>();

const emit = defineEmits<{
  open: [row: BlueprintListRow];
  fetch: [];
  openNav: [];
}>();

const { t, locale } = useI18n();
const blueprints = useBlueprintsStore();
const importStore = useBlueprintImportStore();
const messages = useMessagesStore();

const groups = computed(() => groupRows({ rows: blueprints.rows, locale: locale.value }));
const usedCount = computed(() => blueprints.rows.filter((row) => row.users.length > 0).length);

/**
 * A usable blueprint can be dragged onto a folder of the navigation: filled in, landing there
 * (0.17-Fund 4). A press that does not move stays a click that opens it.
 */
function press(event: PointerEvent, row: BlueprintListRow): void {
  if (isUnusable(row)) return;
  pressToDrag(event, () => {
    const key = blueprintKey(row);
    const look = { icon: null, fallback: iconOf(row), tone: "kind-blueprint", name: row.name };
    return { kind: DRAG_KIND.blueprint, id: key, ids: [key], look };
  });
}

function isOpen(row: BlueprintListRow): boolean {
  return props.isBlueprintShown && isSameBlueprint(row, blueprints.selected);
}

/** "Automation · benutzt von 3", or why HA cannot load it and who stands still therefore. */
function subOf(row: BlueprintListRow): string {
  const count = row.users.length;
  if (isUnusable(row)) {
    const users = count
      ? t("blueprints.list.standStill", { count }, count)
      : t("blueprints.list.unused");
    const what = row.isMissing ? t("blueprints.list.missing") : t("blueprints.list.broken");
    return `${what} · ${users}`;
  }
  const users = count ? t("blueprints.list.usedBy", { count }, count) : t("blueprints.list.unused");
  return `${t(`blueprints.kind.${row.domain}`)} · ${users}`;
}
</script>

<style scoped>
.blueprint-list {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.blueprint-list__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--line);
}

.blueprint-list__head > div {
  flex: 1;
  min-width: 0;
}

.blueprint-list__fetch {
  flex: none;
}

.blueprint-list__head h2 {
  margin: 0;
  font: 700 var(--font-size-22)/1.15 var(--font-display);
  letter-spacing: -0.015em;
}

.blueprint-list__subtitle {
  margin-top: 3px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.blueprint-list__nav-toggle {
  display: none;
}

.blueprint-list__body {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 2px;
  overflow: auto;
  padding: 6px 10px 30px;
}

.blueprint-list__empty {
  padding: 40px 20px;
  color: var(--muted);
  text-align: center;
}

.blueprint-list__group {
  margin: 12px 6px 4px;
  color: var(--muted);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.blueprint-list__group--broken {
  color: var(--err);
}

.blueprint-list__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.blueprint-list__row:hover {
  background: var(--hover);
}

.blueprint-list__row--on,
.blueprint-list__row--on:hover {
  border-color: var(--line-strong);
  background: var(--surface);
}

.blueprint-list__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  font-size: var(--font-size-19);
}

/* A usable one has the blueprint colour (class `kind-blueprint`); one HA cannot load is red */
.blueprint-list__icon--broken {
  background: var(--err-soft);
  color: var(--err);
}

.blueprint-list__main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.blueprint-list__name {
  overflow: hidden;
  font-size: var(--font-size-14);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.blueprint-list__main small {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.blueprint-list__main .blueprint-list__sub--broken {
  color: var(--err);
}

@media (max-width: 1180px) {
  .blueprint-list__nav-toggle {
    display: inline-grid;
  }
}
</style>
