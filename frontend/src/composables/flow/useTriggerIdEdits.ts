import { nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useTriggerIdTexts } from "@/composables/texts/useTriggerIdTexts";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, ConfigPath, DisplayFlow, FlowChange } from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { idNameOf } from "@/utils/flow/ownTriggerIds";
import { triggerEntries } from "@/utils/flow/toDisplayFlow/triggerIds";
import {
  triggerIdChanges,
  triggerIdOptions,
  type TriggerIdNameOf,
} from "@/utils/flow/triggerIdChoices";
import { numbersInFormulas, othersWithId, readsAnyId } from "@/utils/flow/triggerIdNotes";

/** The flow the chips are in (a place's own steps are one of their own), so only its IDs light up. */
const FLOW_VIEW = ".slot-lane, .flow-view";

/**
 * The trigger IDs of the open flow (0.17.0, G2): "Ausgelöst durch" opens with the triggers of the
 * flow as it is shown now, and what follows a value is worked out on the flow at the moment of the
 * click. The IDs given light up. While the window is open a line says what is typed or picked leads
 * to: an ID another trigger has, a formula that reads the number a picked trigger loses.
 */
export function useTriggerIdEdits(flow: Ref<DisplayFlow | null> | undefined) {
  const { t } = useI18n();
  const words = useTriggerIdTexts();
  // An event entity names its ID by its device, as its checks do (Fund 18); the store only once
  // an "Ausgelöst durch" asks
  const nameOf: TriggerIdNameOf = (entityId) => {
    const entity = useLookupsStore().entities.find((item) => item.entityId === entityId);
    return entity ? idNameOf(entity) : null;
  };
  const texts = {
    has: (id: string) => t("flow.triggerId.has", { id }),
    gets: (id: string) => t("flow.triggerId.gets", { id }),
    disabled: t("flow.disabled"),
    place: t("flow.triggerId.place"),
  };

  /**
   * The editor as it opens: "Ausgelöst durch" lists the triggers of the flow, both windows say what
   * the value now leads to. The lines read the flow as it is then, not as it was when it opened.
   */
  function prepare(edit: ChipEdit): ChipEdit {
    const shown = flow?.value;
    const role = edit.triggerId;
    if (!role || !shown) return edit;
    if (role.kind === "trigger") {
      // The only trigger shares its ID with none: no room is kept for a line that never comes
      if (triggerEntries(shown.triggers).length < 2) return edit;
      const { triggerPath } = role;
      return { ...edit, liveNote: (ids) => sameIdNote({ triggerPath, ids }) };
    }
    if (edit.editor.type !== "choice") return edit;
    const options = triggerIdOptions({ flow: shown, nameOf, texts });
    const liveNote = readsAnyId(shown) ? { liveNote: formulaNote } : {};

    return { ...edit, editor: { ...edit.editor, options }, ...liveNote };
  }

  /** „Diese ID hat schon „…“. Bedingungen gelten dann für beide.“ (Session 108, finding 2) */
  function sameIdNote(typed: { triggerPath: ConfigPath; ids: readonly string[] }): string {
    const others = flow?.value ? othersWithId({ flow: flow.value, ...typed }) : [];
    return others.length > 0 ? words.taken(others) : "";
  }

  /** „Eine Formel liest die ID: dort bleibt „0“ stehen.“ (Session 108, finding 7) */
  function formulaNote(picked: readonly string[]): string {
    const numbers = flow?.value ? numbersInFormulas({ flow: flow.value, nameOf, picked }) : [];
    return numbers.length > 0 ? words.formulaKeeps(numbers) : "";
  }

  /**
   * What follows the value, worked out on the flow before it changes. The caller sends it right
   * after its own change, in the same step; the IDs given light up once they are drawn.
   */
  function follow({
    edit,
    value,
    anchor,
    onChange,
  }: {
    edit: ChipEdit;
    value: unknown;
    anchor: HTMLElement;
    onChange: (change: FlowChange) => void;
  }): () => void {
    const shown = flow?.value;
    if (!edit.triggerId || !shown) return () => undefined;
    const { changes, given } = triggerIdChanges({
      role: edit.triggerId,
      value,
      flow: shown,
      nameOf,
    });
    const view = anchor.closest(FLOW_VIEW);

    return () => {
      changes.forEach(onChange);
      // Only now: before the changes there is no drawing to wait for yet
      void nextTick(() => {
        for (const path of given)
          flashElement(view?.querySelector(`[data-path="${path.join(".")}"]`) ?? null);
      });
    };
  }

  return { prepare, follow };
}
