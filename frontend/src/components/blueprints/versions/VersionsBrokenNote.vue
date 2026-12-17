<template>
  <p class="blueprint-versions__offer versions-broken" data-blueprint-versions-broken>
    <span class="mdi mdi-file-alert-outline" />
    <span class="versions-broken__text">{{
      messages.textFor({ error, fallback: t("versions.loadFailed") })
    }}</span>
    <button
      class="btn btn--sm"
      type="button"
      :disabled="isBusy"
      data-blueprint-versions-restart
      @click="isAsking = true"
    >
      {{ t("blueprints.versions.restart") }}
    </button>
  </p>

  <ConfirmDialog
    v-if="isAsking"
    :title="t('blueprints.versions.restartTitle')"
    :text="t('blueprints.versions.restartText')"
    :confirm-label="t('blueprints.versions.restartConfirm')"
    :is-busy="isBusy"
    @cancel="isAsking = false"
    @confirm="restart"
  />
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import type { BlueprintRef } from "@/services/blueprintsService";
import { restartOwnVersions } from "@/services/ownHistoryService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

/**
 * The tab "Versionen" when the version file cannot be read (review 16.12., finding 6 v2): the
 * backend's reason with the file's name, in the row style of "Datei entfernen", and the way out
 * "Versionsgeschichte neu beginnen" after the app's usual question. The file is kept aside, never
 * deleted; the list reads again afterwards.
 */
const props = defineProps<{ target: BlueprintRef; error: unknown }>();

const { t } = useI18n();
const messages = useMessagesStore();
const toasts = useToastStore();
const versions = useBlueprintVersionsStore();
const isAsking = ref(false);
const isBusy = ref(false);

async function restart(): Promise<void> {
  isBusy.value = true;
  try {
    // Nothing kept aside: another window started anew already (counter-review G5)
    const keptAs = await restartOwnVersions(props.target);
    toasts.show({
      text: t(keptAs ? "blueprints.versions.restarted" : "blueprints.versions.restartedAlready"),
    });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isBusy.value = false;
    isAsking.value = false;
    await versions.refresh(props.target);
  }
}
</script>

<style scoped>
.versions-broken {
  border-color: var(--err);
  color: var(--fg);
}

.versions-broken__text {
  flex: 1;
}
</style>
