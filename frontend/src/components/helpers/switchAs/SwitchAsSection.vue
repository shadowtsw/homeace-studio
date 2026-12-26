<template>
  <div class="switch-as-section" data-switch-as-section>
    <template v-if="helper">
      <p class="switch-as-section__now">
        <span class="mdi" :class="SWITCH_AS_ICON[helperKind ?? 'light']" />
        <span>
          {{
            t(isHidden ? "switchAs.nowHidden" : "switchAs.nowVisible", {
              kind: kindWord,
              name: helper.name,
            })
          }}
        </span>
      </p>
      <div class="switch-as-section__buttons">
        <button
          class="btn"
          type="button"
          data-switch-as-open
          @click="emit('open', helper.entityId)"
        >
          <span class="mdi mdi-arrow-right" />{{ t("switchAs.toHelper") }}
        </button>
        <button
          class="btn"
          type="button"
          data-switch-as-undo
          :disabled="isBusy"
          @click="emit('undo', helper)"
        >
          <span class="mdi mdi-undo" />{{ t("switchAs.undo") }}
        </button>
      </div>
    </template>
    <template v-else>
      <p class="switch-as-section__intro">{{ t("switchAs.intro") }}</p>
      <div class="switch-as-section__buttons">
        <MissingNote :labels="[]" :reason="startBlocked.shown.value" data-blocked-reason />
        <button
          class="btn"
          :class="{ 'btn--dimmed': startBlocked.isBlocked.value }"
          type="button"
          data-switch-as-start
          :disabled="isBusy"
          :aria-disabled="startBlocked.isBlocked.value || undefined"
          :title="startBlocked.reason.value ?? undefined"
          @click="startBlocked.run(() => emit('start'))"
        >
          <span class="mdi mdi-swap-horizontal" />{{ t("switchAs.start") }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { isSwitchAsKind, SWITCH_AS_ICON } from "@/constants/switchAs";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

/**
 * "Anzeige in Home Assistant" of a switch (P4, owner 08.12.): "Als Leuchte, Abdeckung … anzeigen …",
 * or, once HA shows it as something else, what it shows up as, "Zum Helfer" and "Wieder als
 * Schalter …" (deletes the helper, like in HA).
 */
const props = defineProps<{
  entityId: string;
  isDisabled: boolean;
  isHidden: boolean;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  start: [];
  open: [entityId: string];
  undo: [helper: Entry];
}>();

const { t } = useI18n();
/** "Als … anzeigen" of a disabled switch: dimmed, a click says why (Fund 19). */
const startBlocked = useBlockedReason(() =>
  props.isDisabled ? t("switchAs.whileDisabled") : null,
);
const entriesStore = useEntriesStore();

const helper = computed(
  () => entriesStore.entries.find((entry) => entry.switchAs?.switchId === props.entityId) ?? null,
);
const helperKind = computed(() => {
  const domain = helper.value?.domain ?? "";
  return isSwitchAsKind(domain) ? domain : null;
});
const kindWord = computed(() =>
  helperKind.value ? t(`switchAs.kinds.${helperKind.value}`) : (helper.value?.domain ?? ""),
);
</script>

<style scoped>
.switch-as-section {
  display: grid;
  gap: 12px;
  padding: 16px;
}

.switch-as-section__now,
.switch-as-section__intro {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  font-size: var(--font-size-13-5);
  line-height: 1.45;
}

.switch-as-section__intro {
  color: var(--muted);
}

.switch-as-section__now .mdi {
  color: var(--kind-helper);
  font-size: var(--font-size-18);
}

.switch-as-section__buttons {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
</style>
