<template>
  <div class="entry-list-head">
    <div class="entry-list-head__title-row">
      <button
        class="icon-btn entry-list-head__nav-toggle"
        type="button"
        :aria-label="t('nav.open')"
        @click="emit('openNav')"
      >
        <span class="mdi mdi-menu" />
      </button>
      <div class="entry-list-head__title">
        <div v-if="title.crumb" class="entry-list-head__crumb">{{ title.crumb }} ›</div>
        <h2>{{ title.name }}</h2>
        <div v-if="title.subtitle" class="entry-list-head__subtitle">{{ title.subtitle }}</div>
        <!-- Only where the view has disabled entities: how many, and a switch to hide them -->
        <div v-if="disabledEntityCount > 0" class="entry-list-head__entities">
          <span>{{
            t("list.entityCount", { count: entityCount }, entityCount) +
            " · " +
            t("list.disabledCount", { count: disabledEntityCount }, disabledEntityCount)
          }}</span>
          <label class="entry-list-head__hide">
            <SwitchToggle v-model="studio.isHidingDisabled" :label="t('list.hideDisabled')" />
            {{ t("list.hideDisabledShort") }}
          </label>
        </div>
        <!-- Left out because they cannot join the open group (setting): how many, and "Anzeigen" -->
        <!-- One run of text, so a narrow list wraps it like a sentence -->
        <p v-if="groupHiddenCount > 0" class="entry-list-head__group-hidden" role="status">
          {{ t("list.groupHidden", { count: groupHiddenCount }, groupHiddenCount) }}
          <span aria-hidden="true">·</span>
          <button class="entry-list-head__show" type="button" @click="openGroup.showMisfits()">
            {{ t("list.groupHiddenShow") }}
          </button>
        </p>
      </div>
      <div ref="newMenu" class="entry-list-head__new">
        <button
          class="btn btn--primary"
          type="button"
          :aria-expanded="isNewMenuOpen"
          aria-haspopup="menu"
          @click="isNewMenuOpen = !isNewMenuOpen"
        >
          <span class="mdi mdi-plus" />
          <span class="entry-list-head__new-label">{{ t("list.new") }}</span>
        </button>
        <div v-if="isNewMenuOpen" class="entry-list-head__new-menu" role="menu" data-own-scroll>
          <button
            v-for="kind in NEW_ENTRY_KINDS"
            :key="kind"
            type="button"
            role="menuitem"
            @click="pickNew(kind)"
          >
            <span class="entry-list-head__new-icon" :class="`kind-${kindOf(kind)}`">
              <span
                class="mdi"
                :class="kind === NEW_ENTRY_KIND.group ? GROUP_ICON : ENTRY_KIND_ICON[kind]"
              />
            </span>
            {{ t(`list.newMenu.${kind}`) }}
          </button>
          <!-- An automation or script from a blueprint, into this folder (0.17) -->
          <button type="button" role="menuitem" data-new-from-blueprint @click="pickBlueprint">
            <span class="entry-list-head__new-icon">
              <span class="mdi mdi-floor-plan" />
            </span>
            {{ t("list.newMenu.fromBlueprint") }}
          </button>
          <div class="entry-list-head__new-sep" role="separator" />
          <button type="button" role="menuitem" @click="pickFolder">
            <span class="entry-list-head__new-icon">
              <span class="mdi mdi-folder-plus-outline" />
            </span>
            {{ isRealCategory ? t("list.newSubfolder") : t("list.newFolder") }}
          </button>
        </div>
      </div>
    </div>

    <label class="entry-list-head__search">
      <span class="mdi mdi-magnify" />
      <input
        v-model="studio.search"
        type="search"
        :placeholder="t('list.search')"
        autocomplete="off"
      />
    </label>

    <ListScopeTabs
      :scopes="studio.scopes"
      :counts="scopeCounts"
      @select="(scope) => studio.selectScope(scope)"
      @toggle="(scope) => studio.toggleListScope(scope)"
    />
  </div>
</template>

<script setup lang="ts">
import { onClickOutside } from "@vueuse/core";
import { ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { MenuOpening } from "@/composables/blueprints/useFromBlueprint";
import type { ListTitle } from "@/composables/entryList/useListTitle";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import {
  ENTRY_KIND,
  ENTRY_KIND_ICON,
  NEW_ENTRY_KIND,
  NEW_ENTRY_KINDS,
  type ListScope,
  type NewEntryKind,
} from "@/constants/entries";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { GROUP_ICON } from "@/constants/groupHelpers";
import { useStudioStore } from "@/stores/studioStore";

import ListScopeTabs from "./ListScopeTabs.vue";

/** The head of the entry list: title with breadcrumb, the "Neu" menu, search and scope tabs. */
defineProps<{
  title: ListTitle;
  /** A real folder is selected (not a filter): "Neu" offers a subfolder of it. */
  isRealCategory: boolean;
  scopeCounts: Record<ListScope, number>;
  /** Plain entities the list shows now. */
  entityCount: number;
  /** Disabled entities of the view, also while hidden; 0 hides the line. */
  disabledEntityCount: number;
  /** Entities left out for the open group; 0 hides the line. */
  groupHiddenCount: number;
}>();

const emit = defineEmits<{
  openNav: [];
  /** "Neu" was picked for this kind; the page opens the matching dialog. */
  create: [kind: NewEntryKind];
  /** "Neuer Ordner" (or subfolder) was picked. */
  addFolder: [];
  /** "Aus Blueprint …": the blueprints open as a menu at the "Neu" button. */
  fromBlueprint: [opening: MenuOpening];
}>();

const { t } = useI18n();
const studio = useStudioStore();
const openGroup = useOpenGroup();

const isNewMenuOpen = ref(false);
const newMenu = useTemplateRef("newMenu");

onClickOutside(newMenu, () => (isNewMenuOpen.value = false));
// Scrolling there leaves the page behind still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock(isNewMenuOpen);

/** A group is a helper: it gets the helpers' color. */
const kindOf = (kind: NewEntryKind): string =>
  kind === NEW_ENTRY_KIND.group ? ENTRY_KIND.helper : kind;

function pickNew(kind: NewEntryKind): void {
  isNewMenuOpen.value = false;
  emit("create", kind);
}

function pickFolder(): void {
  isNewMenuOpen.value = false;
  emit("addFolder");
}

/** Opened like "⋮": from the keyboard the first line takes the focus; touch has no browser hint. */
function pickBlueprint(event: MouseEvent): void {
  isNewMenuOpen.value = false;
  const anchor = newMenu.value?.querySelector<HTMLElement>("button");
  if (!anchor) return;
  emit("fromBlueprint", {
    anchor,
    isKeyboard: event.detail === 0,
    isTouch:
      (event as PointerEvent).pointerType === "touch" ||
      (window.matchMedia?.("(hover: none)").matches ?? false),
  });
}
</script>

<style scoped>
.entry-list-head {
  display: grid;
  gap: 10px;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--line);
}

.entry-list-head__title-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.entry-list-head__nav-toggle {
  display: none;
}

.entry-list-head__title {
  flex: 1;
  min-width: 0;
}

.entry-list-head__new {
  position: relative;
  flex: none;
}

.entry-list-head__new-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 30;
  display: grid;
  gap: 1px;
  min-width: 190px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.entry-list-head__new-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--line);
}

.entry-list-head__new-menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.entry-list-head__new-menu button:hover,
.entry-list-head__new-menu button:focus-visible {
  background: var(--hover);
}

.entry-list-head__new-icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  font-size: 17px;
}

.entry-list-head__crumb {
  color: var(--faint);
  font-size: 12px;
}

.entry-list-head__title h2 {
  margin: 0;
  font: 700 22px/1.15 var(--font-display);
  letter-spacing: -0.015em;
  text-wrap: balance;
}

.entry-list-head__subtitle {
  margin-top: 3px;
  color: var(--muted);
  font-size: 12.5px;
}

.entry-list-head__entities {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-top: 3px;
  color: var(--muted);
  font-size: 12.5px;
}

.entry-list-head__hide {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

/* Quiet like the line of disabled entities above it */
.entry-list-head__group-hidden {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.5;
}

/* "Anzeigen": quiet like "Weitere … anzeigen" under the entities (ListGroupEntities) */
.entry-list-head__show {
  padding: 1px 4px;
  border: 0;
  border-radius: 7px;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.entry-list-head__show:hover {
  background: var(--sunken);
}

.entry-list-head__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--faint);
  font-size: 18px;
}

.entry-list-head__search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.entry-list-head__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--fg);
  font-size: 14px;
}

@media (max-width: 1180px) {
  .entry-list-head__nav-toggle {
    display: inline-grid;
  }
}
</style>
