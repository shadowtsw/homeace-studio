<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('switchAs.dialog.title', { name: target.name })"
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <div class="switch-as">
      <div class="switch-as__kinds" role="radiogroup" :aria-label="t('switchAs.dialog.kinds')">
        <button
          v-for="option in SWITCH_AS_KINDS"
          :key="option"
          type="button"
          role="radio"
          class="switch-as__kind"
          :class="{ 'switch-as__kind--active': kind === option }"
          :aria-checked="kind === option"
          :data-switch-as-kind="option"
          @click="kind = option"
        >
          <span class="mdi" :class="SWITCH_AS_ICON[option]" />
          <span>{{ t(`switchAs.kinds.${option}`) }}</span>
        </button>
      </div>

      <!-- One line high either way, so the dialog never jumps when the kind changes -->
      <div class="switch-as__invert">
        <template v-if="canInvert(kind)">
          <div class="switch-as__invert-row">
            <span class="switch-as__invert-label">
              {{ t("switchAs.invert") }}
            </span>
            <SwitchToggle v-model="invert" :label="t('switchAs.invert')" :disabled="isBusy" />
          </div>
          <small>{{
            t("switchAs.dialog.invertHint", { state: t(`switchAs.invertOn.${kind}`) })
          }}</small>
        </template>
        <small v-else class="switch-as__muted">{{ t("switchAs.dialog.noInvert") }}</small>
      </div>

      <p class="switch-as__note">
        <span class="mdi mdi-information-outline" />
        <span>{{ t(`switchAs.dialog.what.${kind}`, { name: target.name }) }}</span>
      </p>

      <p class="switch-as__text" data-switch-as-users>
        {{ usersText }}
      </p>
      <div v-if="userRows.length > 0" class="switch-as__users">
        <DependencyUserRow
          v-for="{ user, entry } in userRows"
          :key="user.entityId"
          :user="user"
          :entry="entry"
          is-plain
        />
      </div>
      <UnreadFlowsHint :unread="asked.unread.value" />

      <p class="switch-as__text switch-as__back">{{ t("switchAs.dialog.back") }}</p>
    </div>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button class="btn btn--primary" type="submit" :disabled="isBusy" :aria-busy="isBusy">
        {{ t("switchAs.dialog.create") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import DependencyUserRow from "@/components/dependencies/DependencyUserRow.vue";
import UnreadFlowsHint from "@/components/dependencies/UnreadFlowsHint.vue";
import type { SwitchAsTarget } from "@/composables/actions/useEntityActions";
import type { AskedUsers } from "@/composables/dependencies/useAskedUsers";
import {
  canInvert,
  SWITCH_AS_ICON,
  SWITCH_AS_KINDS,
  type SwitchAsKind,
} from "@/constants/switchAs";
import { useEntriesStore } from "@/stores/entriesStore";

/**
 * "„<Schalter>“ anzeigen als …" (HA's `switch_as_x`, owner 08.12.): six tiles in HA's words,
 * "Zustand umkehren" only where HA uses it, what happens, who uses the switch (nothing is changed
 * there, like in HA) and the way back. A fixed size, so nothing jumps while choosing.
 */
const props = defineProps<{
  target: SwitchAsTarget;
  /** Entries that use the switch; they keep using it, so nothing waits for them. */
  asked: AskedUsers;
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [choice: { kind: SwitchAsKind; invert: boolean }];
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();

/** Each user with its entry from the list; null when the list does not have it. */
const userRows = computed(() =>
  props.asked.users.value.map((user) => ({
    user,
    entry: entriesStore.entries.find((item) => item.entityId === user.entityId) ?? null,
  })),
);
/** "Kein Eintrag nutzt den Schalter." only once that is known (0.18). */
const usersText = computed(() => {
  const count = userRows.value.length;
  if (count > 0) return t("switchAs.dialog.usedBy", { count }, count);
  if (props.asked.isSearching.value) return t("deps.askedSearching");
  if (props.asked.hasFailed.value) return t("deps.askedFailed");
  return t("switchAs.dialog.unused");
});

const kind = ref<SwitchAsKind>("light");
const invert = ref(false);

function submit(): void {
  emit("confirm", { kind: kind.value, invert: canInvert(kind.value) && invert.value });
}
</script>

<style scoped>
.switch-as {
  display: grid;
  gap: 14px;
}

.switch-as__kinds {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

/* The tiles of "Neuer Helfer" (NewHelperDialog) */
.switch-as__kind {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 12px 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--muted);
  cursor: pointer;
  font-size: var(--font-size-12);
  font-weight: 600;
  text-align: center;
}

.switch-as__kind .mdi {
  color: var(--kind-helper);
  font-size: var(--font-size-22);
}

.switch-as__kind:hover {
  border-color: var(--line-strong);
}

.switch-as__kind--active {
  border-color: var(--kind-helper);
  background: var(--kind-helper-soft);
  color: var(--fg);
}

.switch-as__invert {
  display: grid;
  gap: 4px;
  min-height: 44px;
  align-content: start;
  color: var(--muted);
  font-size: var(--font-size-12);
}

.switch-as__invert-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.switch-as__invert-label {
  color: var(--fg);
  font-size: var(--font-size-14);
  font-weight: 600;
}

.switch-as__muted {
  color: var(--faint);
}

.switch-as__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.switch-as__note .mdi {
  color: var(--accent);
}

.switch-as__text {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.switch-as__users {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

@media (max-width: 560px) {
  .switch-as__kinds {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
