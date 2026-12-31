<template>
  <p v-if="asked.isSlow.value" class="asked-users__note" data-asked-users-searching>
    {{ t("deps.askedSearching") }}
  </p>
  <p v-else-if="asked.hasFailed.value" class="asked-users__note" data-asked-users-failed>
    {{ t("deps.askedFailed") }}
  </p>
  <template v-if="asked.users.value.length">
    <p class="asked-users__warn">{{ warning }}</p>
    <div class="asked-users__list" data-asked-users>
      <DependencyUserRow
        v-for="user in asked.users.value"
        :key="user.entityId"
        :user="user"
        :entry="entriesStore.entries.find((item) => item.entityId === user.entityId) ?? null"
        is-plain
      />
    </div>
  </template>
  <UnreadFlowsHint :unread="asked.unread.value" />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { AskedUsers } from "@/composables/dependencies/useAskedUsers";
import { useEntriesStore } from "@/stores/entriesStore";

import DependencyUserRow from "./DependencyUserRow.vue";
import UnreadFlowsHint from "./UnreadFlowsHint.vue";

/** Inside "Löschen?" and "Deaktivieren?": who still uses it, or that HomeAce does not know (yet). */
defineProps<{
  asked: AskedUsers;
  /** What becomes of them. */
  warning: string;
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();
</script>

<style scoped>
.asked-users__note {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.asked-users__warn {
  margin: 14px 0 8px;
  color: var(--fg);
  font-weight: 600;
}

.asked-users__list {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
</style>
