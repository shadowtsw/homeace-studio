<template>
  <div class="blueprint-users">
    <p v-if="users.length === 0" class="blueprint-users__empty">
      {{ t("blueprints.users.none") }}
    </p>
    <template v-for="group in groups" :key="group.isOlder ? 'older' : 'newest'">
      <!-- Older versions apart, with the way onto the newest (E3 c, dummy version 73) -->
      <div v-if="group.isOlder" class="blueprint-users__head" data-blueprint-users-older>
        <b>{{ t("blueprints.versions.olderGroup") }}</b>
        <span class="blueprint-users__count">{{ group.rows.length }}</span>
        <span class="blueprint-users__spacer" />
        <button
          v-if="latest !== undefined && canMoveOn"
          class="btn btn--sm"
          type="button"
          data-blueprint-move-all
          @click="emit('moveAll')"
        >
          <span class="mdi mdi-arrow-up-bold" />{{
            t("blueprints.versions.moveTo", { number: latest })
          }}
        </button>
      </div>
      <button
        v-for="user in group.rows"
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
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { ENTRY_KIND_ICON } from "@/constants/entries";
import type { OlderUser } from "@/types/versionMark";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntryKind } from "@/types/entry";
import { userStateKey } from "@/utils/blueprints/ownUsers";

/**
 * Who uses a blueprint (0.17 scene A1, "Benutzt von"): each entry with its folder and whether it is
 * off, disabled in HA or stands still; a click opens it, "← <blueprint>" leads back.
 */
const props = defineProps<{
  users: string[];
  /** Own blueprints: those on an older version, with the version each runs on. */
  older?: OlderUser[];
  /** The newest version, for "Auf Version N umstellen …". */
  latest?: number;
}>();

const emit = defineEmits<{
  select: [entityId: string];
  /** "Auf Version N umstellen …" for every one on an older version. */
  moveAll: [];
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();

type UserRow = {
  entityId: string;
  name: string;
  kind: EntryKind;
  sub: string;
  isStill: boolean;
};

const olderOf = computed(() => new Map((props.older ?? []).map((item) => [item.entityId, item])));

/**
 * "Version 6", or "Version 6 · andere Installation" on another app's copy (Fund 118): its number is
 * that app's, so it is not simply older than this blueprint's newest.
 */
function versionText({ number, isForeign }: OlderUser): string[] {
  const version = t("blueprints.versions.number", { number });
  return isForeign ? [version, t("blueprints.versions.otherInstallation")] : [version];
}

const rows = computed<UserRow[]>(() => {
  const byId = new Map(entriesStore.entries.map((entry) => [entry.entityId, entry]));
  return props.users
    .map((entityId): UserRow => {
      const entry = byId.get(entityId);
      const kind: EntryKind = entityId.startsWith("script.") ? "script" : "automation";
      if (!entry) return { entityId, name: entityId, kind, sub: "", isStill: false };

      const older = olderOf.value.get(entityId);
      const folder = [
        entry.categoryPath ?? t("blueprints.users.noFolder"),
        ...(older ? versionText(older) : []),
      ].join(" · ");
      const key = userStateKey(entry);
      const isStill = key === "blueprints.users.still";
      const state = key ? t(key) : "";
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

/**
 * Someone on an older version that this app knows: only they can move on. Another app's copy
 * (Fund 118) has no history here, and a copy of the newest number (a rest, or another app's taken
 * for this app's until the next save) is no older version: for them "Auf Version N umstellen …"
 * would lead nowhere.
 */
const canMoveOn = computed(() =>
  (props.older ?? []).some((item) => item.isForeign !== true && item.number < (props.latest ?? 0)),
);

/** On the newest first, then "Auf älteren Versionen"; groups without rows left out. */
const groups = computed(() =>
  [
    { isOlder: false, rows: rows.value.filter((row) => !olderOf.value.has(row.entityId)) },
    { isOlder: true, rows: rows.value.filter((row) => olderOf.value.has(row.entityId)) },
  ].filter((group) => group.rows.length > 0),
);
</script>

<style scoped>
.blueprint-users {
  display: grid;
  container: blueprint-users / inline-size;
  gap: 6px;
}

.blueprint-users__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.blueprint-users__count {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.blueprint-users__spacer {
  flex: 1;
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
  font-size: var(--font-size-18);
}

.blueprint-users__main {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.blueprint-users__main small {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.blueprint-users__main .blueprint-users__sub--err {
  color: var(--err);
}

/* Wide (docs/ui/layout.md → "Wide screens"): one flat line, the note right behind the name, and
   "Auf Version N" right behind the count instead of at the far edge. */
@container blueprint-users (min-width: 1100px) {
  .blueprint-users__row {
    padding-block: 7px;
  }

  .blueprint-users__icon {
    width: 26px;
    height: 26px;
    font-size: var(--font-size-16);
  }

  .blueprint-users__main {
    display: flex;
    align-items: baseline;
    gap: 0;
  }

  .blueprint-users__main small::before {
    margin: 0 7px;
    color: var(--faint);
    content: "·";
  }

  .blueprint-users__spacer {
    display: none;
  }
}
</style>
