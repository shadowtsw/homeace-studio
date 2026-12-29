import { computed } from "vue";

import type { CheckupFinding } from "@/services/checkupService";
import { useEditorStore } from "@/stores/editorStore";
import type { Entry } from "@/types/entry";

/** What the detail says about the open entry besides its tabs. */
export function useDetailNotes({
  entry,
  findings,
}: {
  entry: () => Entry | null;
  findings: () => CheckupFinding[];
}) {
  const editorStore = useEditorStore();

  /** The flow comes from a package or other YAML, where HA cannot edit it either. */
  const isYamlElsewhere = computed(() => {
    const { flow } = editorStore;
    if (!flow || flow.entityId !== entry()?.entityId) return false;

    return !flow.isEditable && !flow.blueprint && !flow.hasUnsafeNumber;
  });

  /** Gone or unavailable things are already named in the check-up banner. */
  const hasProblemFinding = computed(() =>
    findings().some((finding) => finding.kind === "gone" || finding.kind === "unavailable"),
  );

  return { isYamlElsewhere, hasProblemFinding };
}
