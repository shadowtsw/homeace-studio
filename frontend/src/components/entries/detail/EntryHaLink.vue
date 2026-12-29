<template>
  <a
    v-if="href && path && isHaPage(path) && !surroundings.isDemoAddon"
    class="btn btn--sm entry-ha-link"
    :href="href"
    target="_blank"
    rel="noopener"
    :title="t(`detail.ha.${action}Title`)"
    :aria-label="t(`detail.ha.${action}Title`)"
    @click="open"
  >
    <span class="mdi mdi-open-in-new" aria-hidden="true" />
    <span class="entry-ha-link__text">{{ t(`detail.ha.${action}`) }}</span>
  </a>

  <!-- At the body: the tab row would hold a fixed dialog inside itself -->
  <Teleport to="body">
    <ConfirmDialog
      v-if="isAsking"
      :title="t('save.unsaved')"
      :text="t('detail.ha.leaveText')"
      :confirm-label="t('detail.ha.leaveConfirm')"
      :is-busy="false"
      @cancel="isAsking = false"
      @confirm="leave"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useHaPageLink } from "@/composables/useHaPageLink";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { isHaPage, isShowPage } from "@/utils/haPage";

/**
 * The way to HA's own editor, for everything HomeAce only shows. In a browser it opens a new tab; in
 * HA's app a new tab would open outside of it, so HA's page takes the place of HomeAce there. From
 * HomeAce's own container it leads to HA's own address.
 */
const props = defineProps<{
  /** HA's page of the entry; null where HA has none. */
  path: string | null;
  /** HA can only show it, too: it comes from YAML elsewhere. */
  isViewOnly: boolean;
}>();

const { t } = useI18n();
/** The demo app has invented entries; HA's editor would open nothing, or a real one of the same name. */
const surroundings = useSurroundingsStore();
const { href, isAsking, open, leave } = useHaPageLink(toRef(props, "path"));

const action = computed(() => (props.isViewOnly || isShowPage(props.path ?? "") ? "show" : "edit"));
</script>

<style scoped>
/* The text gives way before the tabs do: it shrinks first, down to the icon. */
.entry-ha-link {
  flex: 0 1000 auto;
  min-width: 36px;
  margin-left: auto;
  color: var(--fg);
  text-decoration: none;
}

.entry-ha-link__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Too little room for words (phones); the row is the container (EntryDetailTabs). */
@container entry-detail-tabs (max-width: 640px) {
  .entry-ha-link__text {
    display: none;
  }
}
</style>
