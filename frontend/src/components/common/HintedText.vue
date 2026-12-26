<!-- A text with a hint on one of its words ("Zeit unbekannt"): the reason on hover, the rest plain.
     Without a hint, or when the word is not in the text, it is the text alone. -->
<template>
  <span v-if="hint && at >= 0"
    >{{ text.slice(0, at)
    }}<span class="hinted-text__word" :title="hint.title">{{ hint.word }}</span
    >{{ text.slice(at + hint.word.length) }}</span
  >
  <span v-else>{{ text }}</span>
</template>

<script setup lang="ts">
import { computed } from "vue";

import type { TextHint } from "@/types/textHint";

const props = defineProps<{ text: string; hint?: TextHint }>();

const at = computed(() => (props.hint ? props.text.indexOf(props.hint.word) : -1));
</script>

<style scoped>
.hinted-text__word {
  cursor: help;
}
</style>
