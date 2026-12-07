<template>
  <div class="blueprint-users">
    <p v-if="users.length === 0" class="blueprint-users__empty">
      {{ t("blueprints.users.none") }}
    </p>
    <button
      v-for="user in rows"
      :key="user.entityId"
      type="button"
      class="blueprint-users__row"
      :data-blueprint-user="user.entityId"
      @click="emit('select', user.entityId)"
    >
      <span class="blueprint-users__icon" :class="`kind-${user.kind}`">
        <span class="mdi" :class="ENTRY_KIND_ICON[user.kind]" />
      </span>
      <span class="blueprint-users__main">
        <b>{{ user.name }}</b>
        <small :class="{ 'blueprint-users__sub--err': user.isStill }">{{ user.sub }}</small>
      </span>
      <span class="mdi mdi-chevron-right" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { ENTRY_KIND_ICON } from "@/constants/entries";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntryKind } from "@/types/entry";

/** HA marks an automation or script it cannot set up as unavailable. */
const UNAVAILABLE = "unavailable";

/**
 * Who uses a blueprint (0.17 scene A1, "Benutzt von"): each entry with its folder and whether it is
 * off or stands still; a click opens it, "← <blueprint>" leads back.
 */
const props = defineProps<{ users: string[] }>();

const emit = defineEmits<{ select: [entityId: string] }>();

const { t } = useI18n();
const entriesStore = useEntriesStore();

type UserRow = {
  entityId: string;
  name: string;
  kind: EntryKind;
  sub: string;
  isStill: boolean;
};

const rows = computed<UserRow[]>(() => {
  const byId = new Map(entriesStore.entries.map((entry) => [entry.entityId, entry]));
  return props.users
    .map((entityId): UserRow => {
      const entry = byId.get(entityId);
      const kind: EntryKind = entityId.startsWith("script.") ? "script" : "automation";
      if (!entry) return { entityId, name: entityId, kind, sub: "", isStill: false };

      const folder = entry.categoryPath ?? t("blueprints.users.noFolder");
      const isStill = entry.state === UNAVAILABLE;
      const state = isStill
        ? t("blueprints.users.still")
        : entry.state === "off"
          ? t("blueprints.users.off")
          : "";
      return {
        entityId,
        name: entry.name,
        kind: entry.kind,
        sub: state ? `${folder} · ${state}` : folder,
        isStill,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
});
</script>

<style scoped>
.blueprint-users {
  display: grid;
  gap: 6px;
}

.blueprint-users__empty {
  margin: 0;
  padding: 20px 0;
  color: var(--muted);
  text-align: center;
}

.blueprint-users__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.blueprint-users__row:hover {
  background: var(--hover);
}

.blueprint-users__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  font-size: 18px;
}

.blueprint-users__main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.blueprint-users__main small {
  color: var(--muted);
  font-size: 12px;
}

.blueprint-users__main .blueprint-users__sub--err {
  color: var(--err);
}
</style>
