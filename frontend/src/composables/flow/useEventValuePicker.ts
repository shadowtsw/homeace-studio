import type { Ref } from "vue";

import type { ChoiceOption, DisplayFlow, EntityOption, FlowChange } from "@/types/editor";

import { useEventValueMenu, type ValueLine } from "./useEventValueMenu";
import type { OpenMenuOptions } from "./useFlowPopover";

type EventValuePickerOptions = {
  flow: Ref<DisplayFlow | null>;
  /** The flow's own menu (FlowView's popover). */
  openMenu: (options: OpenMenuOptions) => void;
  /** Sends one change of the pick; the flow's own way, so folded blocks follow. */
  send: (change: FlowChange) => void;
};

/**
 * The value menu of Fund 18 in the flow's popover: which value of a kind of event ("Nur bei button
 * ist up"), live while it is open. A drop of the entity opens it (`useFlowEntityDrop`), and so does
 * "Weitere Taste prüfen …" under the trigger (0.17.0, Fund 29); the pick goes through
 * `planEventCheck` either way.
 */
export function useEventValuePicker({ flow, openMenu, send }: EventValuePickerOptions) {
  const eventMenu = useEventValueMenu();

  function offer({
    entity,
    eventType,
    anchor,
  }: {
    entity: EntityOption;
    eventType: string;
    anchor: HTMLElement;
  }): void {
    openMenu({
      title: eventMenu.title({ entity, eventType }),
      options: () => eventMenu.lines({ entity, eventType, flow: flow.value }).map(toChoiceOption),
      anchor,
      onPick: (id) => {
        const check = eventMenu.checkOf({ id, entity, eventType });
        const current = flow.value;
        if (!check || !current) return;
        eventMenu.apply({ flow: current, entity, eventType, check, send });
      },
    });
  }

  return { offer };
}

/** A line of the value menu as an option of the flow's menu. */
function toChoiceOption(line: ValueLine): ChoiceOption {
  return {
    value: line.id,
    label: line.label,
    ...(line.sub ? { sub: line.sub, isSubPlain: true } : {}),
    ...(line.icon ? { icon: line.icon } : {}),
    ...(line.heading ? { heading: line.heading } : {}),
    ...(line.isNote ? { isNote: true } : {}),
  };
}
