import { computed, ref, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { fetchRunning } from "@/services/blueprintsService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnBlueprintStore, type FreshDraft } from "@/stores/ownBlueprintStore";
import { useToastStore } from "@/stores/toastStore";
import { ownAdoptCheck } from "@/utils/blueprints/ownValueAt";

/**
 * "Automation auf die Blueprint umstellen" on the page "Blueprint daraus machen": offered after
 * saving, never done by itself (owner 08.12., "nur A"). Locked while a required value is missing
 * (Fund 19); the save line says so before saving, with the same reason (G14 review, H3).
 */
export function useOwnAdopt(current: ComputedRef<FreshDraft | null>) {
  const { t } = useI18n();
  const own = useOwnBlueprintStore();
  const messages = useMessagesStore();
  const toasts = useToastStore();
  const isAdopting = ref(false);
  const name = (): string => current.value?.from.name ?? "";

  /** Automation or script: the button and the dialogs name what it came from (Session 36, R36-10). */
  const kind = computed(() => (current.value?.from.domain === "script" ? "script" : "automation"));

  /** Before switching: does the automation run exactly as before, and is nothing missing? */
  const adoptCheck = computed(() => ownAdoptCheck(current.value, own.adoptValues));

  /**
   * Why it would stand still, or null. An empty value is no value either: said as such
   * (counter-review G1); a script's words (G14 review, H4).
   */
  const lockReason = computed(() => {
    if (adoptCheck.value.missing.length === 0) return null;
    const what = adoptCheck.value.isEmpty ? "adoptEmpty" : "adoptMissing";
    return t(`blueprints.own.${what}.${kind.value}`, { name: name() });
  });

  /** "Umstellen" while a required value is missing: dimmed, a click says why (Fund 19). */
  const adoptBlocked = useBlockedReason(() => lockReason.value);

  /** The save line: that switching will be locked and why, else that the automation stays. */
  const saveNote = computed(() =>
    lockReason.value === null
      ? t(`blueprints.own.stays.${kind.value}`, { name: name() })
      : t(`blueprints.own.adoptLater.${kind.value}`, { name: name(), reason: lockReason.value }),
  );

  const adoptText = computed(() =>
    adoptCheck.value.isSame
      ? t("blueprints.own.adoptSame", { name: name() })
      : t("blueprints.own.adoptDifferent", { name: name() }),
  );

  /**
   * Switching ends a run in progress, like saving a version does (Session 36, R36-4): the dialog
   * says so, as the version dialogs do. Asked once before it opens, so it keeps its size.
   */
  const isRunning = ref(false);
  async function openAdopt(): Promise<void> {
    const entityId = current.value?.from.entityId;
    if (!entityId) return;
    const running = await fetchRunning([entityId]).catch((): string[] => []);
    isRunning.value = running.includes(entityId);
    isAdopting.value = true;
  }

  async function adopt(): Promise<void> {
    const draft = current.value;
    if (!draft || adoptCheck.value.missing.length > 0) return;
    try {
      await own.adopt({ allowDifferent: !adoptCheck.value.isSame });
      isAdopting.value = false;
      toasts.show({ text: t("blueprints.own.adoptDone", { name: draft.from.name }) });
    } catch (error) {
      isAdopting.value = false;
      toasts.show({
        text: messages.textFor({
          error,
          fallback: t(`blueprints.own.adoptFailed.${kind.value}`, { name: draft.from.name }),
        }),
        tone: "error",
      });
    }
  }

  return { kind, adoptBlocked, saveNote, adoptText, isAdopting, isRunning, openAdopt, adopt };
}
