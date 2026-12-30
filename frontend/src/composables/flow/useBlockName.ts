import { useI18n } from "vue-i18n";

import type { DisplayBlock } from "@/types/editor";
import { shortText } from "@/utils/flow/foldSummary";
import { isScriptStartBlock } from "@/utils/flow/scriptStart";

/**
 * What a block is called in a message about it ("„…“ gelöscht", 0.17.2): as it stands in the flow
 * and at the pointer while it is dragged, its description or else its title with its values. A
 * value that is still missing is a question ("Entität wählen"), no name.
 */
export function useBlockName(): (block: DisplayBlock) => string {
  const { t } = useI18n();

  return (block) => {
    if (block.slot) return t("blueprints.flow.slot", { name: block.title });
    const title = isScriptStartBlock(block.raw) ? t("flow.scriptStart.title") : block.title;
    return shortText({ ...block, title, chips: block.chips.filter((chip) => !chip.isMissing) });
  };
}
