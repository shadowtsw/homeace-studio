<template>
  <button type="button" class="version-row" @click="emit('open')">
    <span class="version-row__line">
      <span class="version-row__icon" :class="`version-row__icon--${version.source}`">
        <span class="mdi" :class="SOURCE_ICONS[version.source]" />
      </span>
      <span class="version-row__main">
        <span class="version-row__when">
          <HintedText :text="when" :hint="whenHint" />
          <span v-if="version.name" class="version-row__name">
            <span class="mdi mdi-pin-outline" />„{{ version.name }}“
          </span>
          <span v-if="isNewest" class="version-row__now">{{ t("versions.isNow") }}</span>
        </span>
        <span class="version-row__source">{{ sourceText }}</span>
      </span>
      <span v-if="summary" class="version-row__summary">{{ summary }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import HintedText from "@/components/common/HintedText.vue";
import type { Version, VersionSource } from "@/services/versionsService";
import type { TextHint } from "@/types/textHint";

const SOURCE_ICONS: Record<VersionSource, string> = {
  base: "mdi-flag-outline",
  homeace: "mdi-pencil-outline",
  outside: "mdi-home-outline",
  offline: "mdi-home-clock-outline",
  restore: "mdi-history",
  ai: "mdi-creation",
};

const props = defineProps<{
  version: Version;
  /** "Heute 20:00" */
  when: string;
  /** Why a word of `when` stands there, on hover. */
  whenHint?: TextHint;
  /** The window of a change while HomeAce Studio was not running, already formatted. */
  between: { from: string; to: string } | null;
  summary: string;
  isNewest: boolean;
  /** In place of where it came from: a blueprint version says who runs on it (E3 a). */
  sub?: string;
}>();

const emit = defineEmits<{ open: [] }>();

const { t } = useI18n();

const sourceText = computed(() => {
  if (props.sub !== undefined) return props.sub;
  const source = t(`versions.source.${props.version.source}`);
  const who = props.version.user ? ` · ${props.version.user.name}` : "";
  const timeWindow = props.between ? ` (${t("versions.between", props.between)})` : "";
  return source + who + timeWindow;
});
</script>

<style scoped>
/* The row is the container: from 1100 px of row it stands in one flat line (docs/ui/layout.md →
   "Wide screens"); the note always follows the text instead of sitting at the right edge. */
.version-row {
  display: block;
  container: version-row / inline-size;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.version-row__line {
  display: flex;
  align-items: center;
  gap: 12px;
}

.version-row:hover {
  border-color: var(--line-strong);
}

.version-row__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
}

.version-row__icon--outside,
.version-row__icon--offline {
  background: var(--warn-soft);
  color: var(--warn);
}

.version-row__icon--restore {
  background: var(--ok-soft);
  color: var(--ok);
}

.version-row__main {
  display: grid;
  flex: 1;
  gap: 1px;
  min-width: 0;
}

.version-row__when {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}

.version-row__name {
  color: var(--accent);
}

.version-row__now {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-10-5);
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.version-row__source,
.version-row__summary {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.version-row__summary {
  max-width: 46%;
  text-align: right;
}

@media (min-width: 641px) {
  .version-row__line {
    display: grid;
    grid-template-columns: auto minmax(0, max-content) minmax(0, 1fr);
    align-items: baseline;
    gap: 1px 0;
  }

  .version-row__icon {
    grid-row: span 2;
    align-self: center;
    margin-right: 12px;
  }

  .version-row__main {
    display: contents;
  }

  .version-row__when {
    grid-column: 2 / -1;
  }

  .version-row__source {
    grid-column: 2;
  }

  .version-row__summary {
    grid-column: 3;
    max-width: none;
    text-align: left;
  }

  .version-row__summary::before,
  .version-row__source::before {
    margin: 0 7px;
    color: var(--faint);
    content: "·";
  }

  .version-row__source::before {
    content: none;
  }

  @container version-row (min-width: 1100px) {
    .version-row {
      padding-block: 7px;
    }

    .version-row__line {
      grid-template-columns: auto repeat(2, minmax(0, max-content)) minmax(0, 1fr);
    }

    .version-row__icon {
      grid-row: auto;
      width: 26px;
      height: 26px;
    }

    .version-row__when,
    .version-row__source,
    .version-row__summary {
      grid-column: auto;
    }

    .version-row__source::before {
      content: "·";
    }
  }
}

@media (max-width: 640px) {
  .version-row__line {
    flex-wrap: wrap;
  }

  .version-row__summary {
    flex-basis: 100%;
    max-width: none;
    padding-left: 42px;
    text-align: left;
  }
}
</style>
