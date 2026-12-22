import { useI18n } from "vue-i18n";

import { FLOW_KINDS } from "@/constants/entries";
import { fetchRunning } from "@/services/blueprintsService";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

/** Builds the toast text once the rename went through. */
type RenameToastText = (name: string) => string;

/** Whether renaming to `name` writes the file: HA reloads the flow then, ending a run. */
function writesFile(file: NameInFileState, name: string): boolean {
  return file.status !== "kept" && file.alias !== name;
}

/**
 * The toast after renaming in the title or the list (0.17.3, questions 5 and 6): it says when the
 * entry's YAML file keeps its old name, from the same decision as the hint in the name field
 * (`GET /entries/:id/name-in-file`), and when the rename ended a run in progress. Both asked before
 * the rename, because the rename changes the file and ends the run. Both never meet: a file HomeAce
 * does not write is not reloaded.
 */
export function useRenameToast() {
  const { t } = useI18n();

  /** Only automations and scripts: their file is the YAML file, and only they run. */
  async function readFlow(entry: Entry): Promise<[NameInFileState | null, boolean]> {
    if (!entry.isInRegistry || !FLOW_KINDS.includes(entry.kind)) return [null, false];
    return Promise.all([
      fetchNameInFile(entry.entityId).catch(() => null),
      fetchRunning([entry.entityId])
        .then((running) => running.includes(entry.entityId))
        .catch(() => false),
    ]);
  }

  /** Reads what the file will do, then gives the text for the toast after the rename. */
  async function prepare(entry: Entry): Promise<RenameToastText> {
    const [file, isRunning] = await readFlow(entry);
    return (name) => {
      if (file?.status === "kept" && file.reason !== "yaml") {
        return t("toast.renamedKeepsFile", { alias: file.alias ?? entry.name });
      }
      if (file && isRunning && writesFile(file, name)) return t("toast.renamedRunStopped");
      return t("toast.renamedEntry", { name });
    };
  }

  return { prepare };
}
