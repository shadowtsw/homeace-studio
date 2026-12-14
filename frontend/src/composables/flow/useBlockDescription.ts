import { ref } from "vue";

import type { ConfigPath, DisplayBlock, FlowChange } from "@/types/editor";
import { parsePath } from "@/utils/flow/configPath";

/** Where HA keeps a block's own name, which HomeAce shows as its description. */
const DESCRIPTION_KEY = "alias";

/**
 * Typing a block's description in its head (0.17.0, Fund 17): one block at a time; taking it sets
 * HA's `alias` of the block, empty removes it. Only the draft changes, not HA.
 */
export function useBlockDescription({ send }: { send: (change: FlowChange) => void }) {
  /** The block whose head shows the field; null for none. */
  const describingId = ref<string | null>(null);

  function startDescribing(block: DisplayBlock): void {
    describingId.value = block.id;
  }

  function describe({ block, text }: { block: DisplayBlock; text: string }): void {
    describingId.value = null;
    const path: ConfigPath = [...parsePath(block.id), DESCRIPTION_KEY];
    send({ type: "set", path, value: text === "" ? undefined : text });
  }

  function stopDescribing(): void {
    describingId.value = null;
  }

  return { describingId, startDescribing, describe, stopDescribing };
}
