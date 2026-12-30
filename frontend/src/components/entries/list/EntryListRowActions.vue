<template>
  <button
    v-if="entry.isInRegistry && !isRenaming"
    class="icon-btn entry-list-row__rename"
    type="button"
    :title="t('list.rename')"
    :aria-label="t('list.rename')"
    @click="emit('startRename')"
  >
    <span class="mdi mdi-pencil-outline" />
  </button>
  <button
    v-if="canDuplicate && !isRenaming"
    class="icon-btn entry-list-row__rename"
    type="button"
    :title="t('detail.duplicate')"
    :aria-label="t('detail.duplicate')"
    :disabled="isDuplicating"
    :aria-busy="isDuplicating"
    @click="emit('duplicate')"
  >
    <span class="mdi mdi-content-copy" />
  </button>
  <RowMenuButton
    v-if="!isRenaming"
    :ctx-key="contextKey({ kind: CONTEXT_KIND.entry, id: entry.entityId })"
    :name="entry.name"
  />

  <span v-if="isMoving" class="busy-spin entry-list-row__moving" role="status" />
  <SwitchToggle
    v-if="canToggle(entry)"
    :model-value="isOn(entry)"
    :label="t('detail.switch')"
    :disabled="pendingAction !== undefined"
    @update:model-value="emit('act', entry, toggleAction(entry))"
  />
  <button
    v-else-if="supportsAction({ entry, action: ENTRY_ACTION.run })"
    class="entry-list-row__run"
    type="button"
    :aria-label="t(`detail.run.${entry.domain}`)"
    :title="t(`detail.run.${entry.domain}`)"
    :disabled="pendingAction !== undefined"
    :aria-busy="pendingAction === ENTRY_ACTION.run"
    @click="emit('act', entry, ENTRY_ACTION.run)"
  >
    <span class="mdi mdi-play" />
  </button>
  <span v-else-if="stateText" class="entry-list-row__state">{{ stateText }}</span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import RowMenuButton from "@/components/common/RowMenuButton.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { ENTRY_ACTION, type EntryAction } from "@/constants/entries";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";
import {
  canDuplicate as canDuplicateEntry,
  canToggle,
  isOn,
  supportsAction,
  toggleAction,
} from "@/utils/entries/entryActions";

/** What stands at the right end of an entry row: rename, copy, "⋮", and switch, run or state. */
const props = defineProps<{
  entry: Entry;
  /** The name is an input right now: the buttons give way. */
  isRenaming?: boolean;
  /** On its way into a folder: a spinner shows. */
  isMoving: boolean;
}>();

const emit = defineEmits<{
  act: [entry: Entry, action: EntryAction];
  startRename: [];
  duplicate: [];
}>();

const { t } = useI18n();
const currentStateText = useCurrentStateText();
const entriesStore = useEntriesStore();
const busy = useBusyStore();

/** "Ausführen" or a switch waiting for HA (stores/entriesStore.ts). */
const pendingAction = computed(() => entriesStore.pendingActions[props.entry.entityId]);

/** Copies automations, scripts and storage helpers; scenes and template/group helpers not yet. */
const canDuplicate = computed(() => canDuplicateEntry(props.entry));
/** HA takes a moment for a copy; until then the button spins, also when the pointer has moved on. */
const isDuplicating = computed(() => busy.isBusy(BUSY_KEY.duplicate(props.entry.entityId)));

const stateText = computed(() => {
  const { entityId, state, isStateHidden } = props.entry;

  return currentStateText({ entityId, state: state ?? "", isStateHidden });
});
</script>

<style scoped>
.entry-list-row__moving {
  color: var(--muted);
}

.entry-list-row--misfit .entry-list-row__state {
  color: var(--faint);
}

.entry-list-row--misfit .switch-toggle,
.entry-list-row--misfit .entry-list-row__run {
  opacity: 0.45;
}

.entry-list-row__run {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
  color: var(--kind-script);
  cursor: pointer;
  font-size: var(--font-size-16);
}

.entry-list-row__run:hover {
  background: var(--kind-script-soft);
}

.entry-list-row__state {
  flex: none;
  max-width: 35%;
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

@media (pointer: coarse) {
  .entry-list-row__run {
    width: 36px;
    height: 36px;
  }
}

.entry-list-row__rename {
  width: 28px;
  height: 28px;
  opacity: 0;
  font-size: var(--font-size-16);
}

.entry-list-row:hover .entry-list-row__rename,
.entry-list-row__rename:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .entry-list-row__rename {
    display: none;
  }
}
</style>
