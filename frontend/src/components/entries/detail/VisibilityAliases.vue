<template>
  <div class="visibility-aliases">
    <p v-if="aliases === null" class="visibility-aliases__loading">
      {{ t("visibility.loading") }}
    </p>
    <template v-else>
      <span v-for="alias in aliases" :key="alias" class="visibility-aliases__alias">
        {{ alias }}
        <button
          type="button"
          :aria-label="t('visibility.removeAlias', { alias })"
          :title="t('visibility.removeAlias', { alias })"
          :disabled="isBusy"
          @click="remove(alias)"
        >
          <span class="mdi mdi-close" />
        </button>
      </span>
      <form class="visibility-aliases__add" @submit.prevent="add">
        <input
          v-model="draft"
          class="field-input"
          :placeholder="t('visibility.aliasPlaceholder')"
          :aria-label="t('visibility.aliasPlaceholder')"
          :disabled="isBusy"
          maxlength="100"
        />
        <button
          class="btn"
          type="submit"
          :class="{ 'btn--dimmed': blocked.isBlocked.value && draft.trim() !== '' }"
          :disabled="isBusy || draft.trim() === ''"
          :aria-busy="isBusy && draft.trim() !== ''"
          :aria-disabled="blocked.isBlocked.value || undefined"
          :title="blocked.reason.value ?? undefined"
        >
          <span class="mdi mdi-plus" />{{ t("visibility.addAlias") }}
        </button>
      </form>
      <MissingNote :labels="[]" :reason="blocked.shown.value" data-blocked-reason />
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";

/**
 * The aliases of an entry or entity under "Sichtbarkeit": chips with "×" and a field to add one.
 * Saved right away by the owner of the list; the same for entries and plain entities.
 */
const props = defineProps<{
  /** null while they load (an entry's aliases come one entry at a time). */
  aliases: readonly string[] | null;
  isBusy: boolean;
  /** Another entry or entity: the typed alias belongs to the old one. */
  ownerId: string;
  /** Why the list cannot be saved right now: it goes to HA whole, so it must be today's. */
  blockedBy?: string | null;
}>();

const emit = defineEmits<{
  save: [aliases: string[]];
}>();

const { t } = useI18n();
const draft = ref("");
const blocked = useBlockedReason(() => props.blockedBy, { briefBlockOf: () => props.ownerId });

watch(
  () => props.ownerId,
  () => (draft.value = ""),
);

function remove(alias: string): void {
  blocked.run(() => emit("save", props.aliases?.filter((item) => item !== alias) ?? []));
}

function add(): void {
  const alias = draft.value.trim();
  if (!alias || props.aliases === null) return;
  if (blocked.isBlocked.value) return blocked.run(() => undefined);

  draft.value = "";
  // "küche" next to "Küche" is the same alias (the entries' rule, now for entities too)
  const lower = alias.toLocaleLowerCase();
  if (props.aliases.some((item) => item.toLocaleLowerCase() === lower)) return;
  emit("save", [...props.aliases, alias]);
}
</script>

<style scoped>
.visibility-aliases {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}

.visibility-aliases__alias {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 4px 3px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  font-size: var(--font-size-13);
}

.visibility-aliases__alias button {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.visibility-aliases__alias button:hover {
  background: var(--sunken);
  color: var(--fg);
}

.visibility-aliases__add {
  display: flex;
  flex: 1 1 220px;
  gap: 6px;
}

.visibility-aliases__add .field-input {
  flex: 1;
  min-width: 0;
}

.visibility-aliases__add .btn {
  gap: 4px;
}

.visibility-aliases__loading {
  margin: 0;
  color: var(--muted);
}
</style>
