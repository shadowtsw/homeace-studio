import { useI18n } from "vue-i18n";

import { ENTRY_KIND } from "@/constants/entries";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

/** Builds the toast text once the rename went through. */
type RenameToastText = (name: string) => string;

/** Only automations and scripts keep a name HomeAce may not write (outside their file, numbers). */
const FILE_KINDS: readonly string[] = [ENTRY_KIND.automation, ENTRY_KIND.script];

/**
 * The toast after renaming in the title or the list (0.17.3, question 5): it says when the entry's
 * YAML file keeps its old name, from the same decision as the hint in the name field
 * (`GET /entries/:id/name-in-file`). Asked before the rename, because the rename changes the file.
 */
export function useRenameToast() {
  const { t } = useI18n();

  async function readFile(entry: Entry): Promise<NameInFileState | null> {
    if (!entry.isInRegistry || !FILE_KINDS.includes(entry.kind)) return null;
    return fetchNameInFile(entry.entityId).catch(() => null);
  }

  /** Reads what the file will do, then gives the text for the toast after the rename. */
  async function prepare(entry: Entry): Promise<RenameToastText> {
    const file = await readFile(entry);
    const isKept = file?.status === "kept" && file.reason !== "yaml";
    return (name) =>
      isKept
        ? t("toast.renamedKeepsFile", { alias: file.alias ?? entry.name })
        : t("toast.renamedEntry", { name });
  }

  return { prepare };
}
