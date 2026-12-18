import type { Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import type { BlockSection, BlockType, ChoiceOption, EditorCatalog } from "@/types/editor";
import { blockTypes } from "@/utils/flow/blockTypes";

import { useKeptTexts } from "./useKeptTexts";

export type UseTypePickerOptions = {
  catalog: Ref<EditorCatalog | null>;
  isTechnicalDetailsVisible: Ref<boolean>;
  /** The flow of an own blueprint, which Home Assistant has no editor for. */
  isOwnBlueprint: () => boolean;
};

/**
 * What "+ Auslöser", "+ Bedingung" and "+ Aktion" offer, for `useFlowPopover`: the hand-made types
 * first, then everything HA describes. A type HomeAce cannot set up stands grey with the reason.
 */
export function useTypePicker({
  catalog,
  isTechnicalDetailsVisible,
  isOwnBlueprint,
}: UseTypePickerOptions) {
  const { t, te } = useI18n();
  const flowTexts = useFlowTexts();
  const { fieldLockText } = useKeptTexts();

  /** "Einschalten" exists for lights, switches and scripts alike; the kind tells them apart. */
  function kindOf(key: string): string | undefined {
    const domain = key.split(".")[0] ?? "";
    return te(`picker.kinds.${domain}`) ? t(`picker.kinds.${domain}`) : undefined;
  }

  /** The types of a section and their lines, which name them by their place in `types`. */
  function typesOf(section: BlockSection): { types: BlockType[]; options: ChoiceOption[] } {
    const types = blockTypes({
      section,
      catalog: catalog.value,
      titles: flowTexts.value.titles,
    });
    const labelCount = new Map<string, number>();
    for (const type of types) labelCount.set(type.label, (labelCount.get(type.label) ?? 0) + 1);

    const second = (type: BlockType): Partial<ChoiceOption> => {
      const { lock } = type;
      if (lock) {
        const sub = fieldLockText({ lock, isOwnBlueprint: isOwnBlueprint() });
        return { isDisabled: true, sub, isSubPlain: true };
      }
      if (isTechnicalDetailsVisible.value) return { sub: type.key };

      const isAmbiguous = (labelCount.get(type.label) ?? 0) > 1;
      return { sub: isAmbiguous ? kindOf(type.key) : undefined };
    };
    const options = types.map((type, index) => ({
      value: String(index),
      label: type.label,
      icon: type.icon,
      ...second(type),
    }));

    return { types, options };
  }

  return { typesOf };
}
