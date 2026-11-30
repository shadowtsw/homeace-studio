<template>
  <a
    v-if="page && path && isHaPage(path)"
    class="btn btn--sm entry-ha-link"
    :href="path"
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
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { haWindow } from "@/services/iconPacksService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { goToHaPage, isHaApp, isHaPage, isShowPage, type HaPageWindow } from "@/utils/haPage";

/**
 * The way to HA's own editor, for everything HomeAce only shows. In a browser it opens a new tab; in
 * HA's app a new tab would open outside of it, so HA's page takes the place of HomeAce there.
 */
const props = defineProps<{
  /** HA's page of the entry; null where HA has none. */
  path: string | null;
  /** HA can only show it, too: it comes from YAML elsewhere. */
  isViewOnly: boolean;
}>();

const { t } = useI18n();
const editor = useEditorStore();
const drafts = useDraftsStore();

/** Null outside HA (own port, demo): HA's pages are not there. */
const page = haWindow() as HaPageWindow | null;
const isAsking = ref(false);

const action = computed(() => (props.isViewOnly || isShowPage(props.path ?? "") ? "show" : "edit"));
const hasUnsaved = computed(() => editor.unsavedIds.size > 0 || drafts.unsavedIds.size > 0);

function open(event: MouseEvent): void {
  // A browser follows the link itself
  if (!page || !isHaApp(page)) return;

  event.preventDefault();
  if (hasUnsaved.value) isAsking.value = true;
  else leave();
}

function leave(): void {
  isAsking.value = false;
  if (page && props.path) goToHaPage({ page, path: props.path });
}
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
