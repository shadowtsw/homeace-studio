import { nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, DisplayFlow, FlowChange } from "@/types/editor";
import { flashElement } from "@/utils/flash";
import { idNameOf } from "@/utils/flow/ownTriggerIds";
import {
  triggerIdChanges,
  triggerIdOptions,
  type TriggerIdNameOf,
} from "@/utils/flow/triggerIdChoices";

/** The flow view the chips are in, so an ID lights up in this flow only. */
const FLOW_VIEW = ".flow-view";

/**
 * The trigger IDs of the open flow (0.17.0, G2): "Ausgelöst durch" opens with the triggers of the
 * flow as it is shown now, and what follows a value is worked out on the flow at the moment of the
 * click. The IDs given light up.
 */
export function useTriggerIdEdits(flow: Ref<DisplayFlow | null> | undefined) {
  const { t } = useI18n();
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
  };

  /** The editor as it opens: "Ausgelöst durch" lists the triggers of the flow. */
  function prepare(edit: ChipEdit): ChipEdit {
    const shown = flow?.value;
    if (edit.triggerId?.kind !== "condition" || !shown || edit.editor.type !== "choice")
      return edit;
    const options = triggerIdOptions({ flow: shown, nameOf, texts });

    return { ...edit, editor: { ...edit.editor, options } };
  }

  /** The changes that follow the value, in the same step; the IDs given light up afterwards. */
  function follow({
    edit,
    value,
    anchor,
  }: {
    edit: ChipEdit;
    value: unknown;
    anchor: HTMLElement;
  }): FlowChange[] {
    const shown = flow?.value;
    if (!edit.triggerId || !shown) return [];
    const { changes, given } = triggerIdChanges({
      role: edit.triggerId,
      value,
      flow: shown,
      nameOf,
    });
    const view = anchor.closest(FLOW_VIEW);
    void nextTick(() => {
      for (const path of given)
        flashElement(view?.querySelector(`[data-path="${path.join(".")}"]`) ?? null);
    });

    return changes;
  }

  return { prepare, follow };
}
