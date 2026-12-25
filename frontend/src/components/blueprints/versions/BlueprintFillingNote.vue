<template>
  <p class="blueprint-filling-note" data-blueprint-filling>{{ text }}</p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useWhyText } from "@/composables/blueprints/useWhyText";
import type { FillingMove } from "@/types/blueprintVersions";
import { HA_HINT, type HaHint } from "@/utils/blueprints/stuckRows";
import { TARGET_HINT, type TargetHint } from "@/utils/blueprints/versionTargets";

type Refused = Extract<HaHint, { reason: string }>;
const isRefused = (hint: TargetHint): hint is Refused =>
  hint.kind === HA_HINT.refused || hint.kind === HA_HINT.stillRefused;

/**
 * The head's line after "Wert eintragen …" (E3 c): what to do for version N, as the row in the
 * dialog said it (0.17.3, Fund 83). Values missing; else why HA would not take them, in the app's
 * words where HomeAce found it itself; else only to check them.
 */
const props = defineProps<{ filling: FillingMove }>();

const { t } = useI18n();
const whyOf = useWhyText();

const text = computed(() => {
  const { number, hints } = props.filling;
  const say = (key: string, params: Record<string, unknown> = {}) =>
    t(`blueprints.versions.${key}`, { number, ...params });
  const isMissing = hints.some(
    (hint) => hint.kind === TARGET_HINT.missing || hint.kind === HA_HINT.stillMissing,
  );
  if (isMissing) return say("filling");
  const refused = hints.find(isRefused);
  if (!refused) return say("fillingCheck");
  const why = whyOf(refused.why);
  return why === null
    ? say("fillingRefused", { reason: refused.reason })
    : say("fillingWhy", { why });
});
</script>

<style scoped>
.blueprint-filling-note {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: var(--font-size-13);
}
</style>
