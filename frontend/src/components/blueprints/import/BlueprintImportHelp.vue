<template>
  <!--
    Help with a picture (owner 11.12., new pattern, docs/ui/layout.md → Consistency): a sketch made of
    the app's own parts shows where the link behind a forum's "Import Blueprint" button hides. The
    sketch is decoration for screen readers; the sentence below carries the help.
  -->
  <div class="import-help" data-import-help>
    <div class="import-help__sketch" aria-hidden="true">
      <div class="import-help__source">
        <span class="import-help__button">
          {{ t("blueprints.import.help.button") }}
          <span class="mdi mdi-cursor-default import-help__pointer" />
        </span>
        <span class="import-help__menu">
          <span class="import-help__item">{{ t("blueprints.import.help.menuOpen") }}</span>
          <span class="import-help__item import-help__item--on">
            <span class="mdi mdi-link-variant" />{{ t("blueprints.import.help.menuCopy") }}
          </span>
          <span class="import-help__item">{{ t("blueprints.import.help.menuSave") }}</span>
        </span>
      </div>
      <span class="mdi mdi-arrow-right import-help__arrow" />
      <span class="import-help__paste">
        <span class="mdi mdi-content-paste" />{{ t("blueprints.import.help.paste")
        }}<span class="mdi mdi-arrow-down" />
      </span>
    </div>
    <p class="import-help__text" data-import-help-text>{{ t("blueprints.import.help.text") }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

const { t } = useI18n();
</script>

<style scoped>
.import-help {
  display: grid;
  gap: 8px;
}

.import-help__sketch {
  justify-self: start;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 16px;
  max-width: 100%;
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.import-help__source {
  display: grid;
  justify-items: start;
  gap: 4px;
  min-width: 0;
}

/* Looks like the app's small button; only a picture, never clickable */
.import-help__button {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-12-5);
  font-weight: 600;
  white-space: nowrap;
}

.import-help__pointer {
  position: absolute;
  right: -12px;
  bottom: -12px;
  color: var(--fg);
  font-size: var(--font-size-20);
  line-height: 1;
}

/* Looks like QuickMenu: the browser's menu on a right-click */
.import-help__menu {
  display: grid;
  gap: 1px;
  max-width: 100%;
  margin-left: 34px;
  padding: 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow);
  font-size: var(--font-size-12-5);
}

.import-help__item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  color: var(--faint);
  overflow-wrap: anywhere;
}

.import-help__item--on {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent);
  color: var(--fg);
  font-weight: 600;
}

.import-help__item--on .mdi {
  color: var(--accent);
}

.import-help__arrow {
  align-self: center;
  color: var(--muted);
  font-size: var(--font-size-20);
}

/* A plain solid frame like a field: dashed means "drop here" in the app (owner 11.12.) */
.import-help__paste {
  align-self: flex-end;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-12-5);
  font-weight: 600;
  white-space: nowrap;
}

/* Beside the input (wide import card) the "paste" arrow points right, to the input. */
@container blueprint-import (min-width: 1100px) {
  .import-help__paste .mdi-arrow-down {
    rotate: -90deg;
  }
}

.import-help__paste .mdi {
  color: var(--accent);
}

.import-help__text {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.6;
}
</style>
