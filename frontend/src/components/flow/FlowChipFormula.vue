<template>
  <!-- A simple pattern in words, any other formula as it is written -->
  <template v-if="words">
    <span v-if="words.before" class="flow-block-chip__word">{{ words.before }}</span>
    <span class="flow-block-chip__ref">
      {{ look.name }}<SameNameId :entity-id="look.sameNameId" />
    </span>
    <span v-if="words.after" class="flow-block-chip__word">{{ words.after }}</span>
  </template>
  <template v-else>
    <span
      class="mdi flow-block-chip__fx"
      :class="look.hasUnknown ? 'mdi-alert-circle-outline' : 'mdi-function-variant'"
    />
    <span class="flow-block-chip__code">{{ text }}</span>
  </template>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SameNameId from "@/components/common/SameNameId.vue";
import type { FormulaLook } from "@/types/editor";

/** A formula inside a chip of a block (#7): words for a simple pattern, else the formula. */
const props = defineProps<{ look: FormulaLook; text: string }>();

const { t } = useI18n();

/** Stands for the entity's name while the sentence around it is split. */
const NAME_MARK = String.fromCodePoint(0xe000);

/**
 * "Wert von {name}" / "{name} ist an": the words before and after the name, in the UI language. The
 * space toward the name stays, so screen readers and copying read words, not "Wert vonSoll" (the
 * chip's gap draws the room; a space at a line's end shows nothing).
 */
const words = computed(() => {
  const { look } = props;
  if (look.kind === "formula") return null;

  const [before = "", after = ""] = t(`flow.formula.${look.kind}`, { name: NAME_MARK }).split(
    NAME_MARK,
  );
  return {
    before: before.trim() === "" ? "" : `${before.trim()} `,
    after: after.trim() === "" ? "" : ` ${after.trim()}`,
  };
});
</script>

<style scoped>
/* The words around a name step back like a label, the name reads like an entity. */
.flow-block-chip__word {
  color: var(--muted);
  font-weight: 500;
}

/* As written, on one line, cut at the chip's end (the window shows all). */
.flow-block-chip__code {
  min-width: 0;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: var(--font-size-12-5);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-block-chip__fx {
  flex: none;
  color: var(--muted);
}

.flow-block-chip--gone .flow-block-chip__fx,
.flow-block-chip--gone .flow-block-chip__word {
  color: var(--err);
}

/* A narrow block: cut to one line of its own below the label (see FlowBlockChip) */
@container flow-head (max-width: 440px) {
  .flow-block-chip__fx {
    margin-right: 5px;
  }

  .flow-block-chip__code {
    display: inline-block;
    max-width: 100%;
    vertical-align: bottom;
  }
}
</style>
