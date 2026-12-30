import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { HELPER_VALUE_COMMAND, type HelperValueCommand } from "@/core/helpers/helperValue";
import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import { useHelperValueStore } from "@/stores/helperValueStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import type { HelperValueDraft } from "@/utils/helpers/helperValueForm";

import { useHelperValueText } from "./useHelperValueText";

export type SendHelperValue = {
  command: HelperValueCommand;
  value?: unknown;
  /** Which button spins; the command itself unless it has several buttons. */
  button?: string;
};

/** The typed fields a command uses up; "+", "−" and the rest leave them. */
const USED_FIELDS: Partial<Record<HelperValueCommand, (keyof HelperValueDraft)[]>> = {
  [HELPER_VALUE_COMMAND.set]: ["value", "date", "time"],
  [HELPER_VALUE_COMMAND.start]: ["duration"],
};

/**
 * The tab "Wert" of the open helper: reads its value, again whenever its state changes in HA, sets
 * it, and keeps what was typed until it is set or the helper changes.
 */
export function useHelperValue(entry: () => Entry) {
  const store = useHelperValueStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const { t } = useI18n();
  const valueText = useHelperValueText();

  const draft = ref<HelperValueDraft>({});
  const state = computed(() => store.states[entry().entityId]);
  const pendingButton = computed(() => store.pending[entry().entityId] ?? null);

  // Four sources, so a list that only arrives anew reads nothing. A password helper's list entry has
  // no state, only the moment it changed
  watch(
    [
      () => entry().entityId,
      () => entry().registryId,
      () => entry().state,
      () => entry().stateChangedAt,
    ],
    ([entityId, registryId], before) => {
      const isSame = before[0] === entityId && before[1] === registryId;
      if (isSame) return void store.load(entityId);
      draft.value = {};
      void store.open(entityId);
    },
    { immediate: true },
  );

  // Closing the browser tab asks, as for text in the cards under "Eigenschaften"
  useUnsavedForm(computed(() => Object.values(draft.value).some((typed) => typed !== undefined)));

  function sentText({ entityId, name }: Entry, isSecret: boolean): string {
    const value = store.states[entityId]?.value;
    if (isSecret) return t("helperValue.toastSecret", { name });
    if (!value?.isAvailable) return t("helperValue.toastDone", { name });

    return t("helperValue.toast", { name, value: valueText({ entityId, current: value }) });
  }

  /** Errors and success become a toast that names the helper, also after another one was opened. */
  async function send({ command, value, button = command }: SendHelperValue): Promise<void> {
    const sentTo = entry();
    const { entityId, registryId } = sentTo;
    const before = state.value?.value;
    const sent = { ...draft.value };

    try {
      const result = await store.send({ entityId, registryId, command, value, button });
      if (!result) return;
      const isSecret = [before, result.value].some(
        (seen) => seen?.kind === "input_text" && seen.isAvailable && seen.isSecret,
      );
      toasts.show({ text: sentText(sentTo, isSecret) });
      if (entry().entityId !== entityId) return;
      // What was typed on while HA answered stays
      for (const field of USED_FIELDS[command] ?? []) {
        if (draft.value[field] === sent[field]) delete draft.value[field];
      }
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
    }
  }

  return { draft, state, pendingButton, send, reload: () => store.open(entry().entityId) };
}
