import { useI18n } from "vue-i18n";

import { FLOW_KINDS } from "@/constants/entries";
import { fetchRunning } from "@/services/blueprintsService";
import { fetchNameInFile, type NameInFileState } from "@/services/entriesService";
import type { Entry } from "@/types/entry";

/** Builds the toast text once the rename went through. */
type RenameToastText = (name: string) => string;

/**
 * How long the rename waits for the two questions before it. A hanging HA must not hold the rename
 * up without a sign (Session 151, note F): after this it goes on, with the old toast.
 */
const ASK_MAX_MS = 2000;

type Read = [file: NameInFileState | null, isRunning: boolean];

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
 *
 * The file is asked about for every kind: a scene or helper from YAML (a package,
 * configuration.yaml) keeps its name there too (Session 147 question 3). Only automations and
 * scripts run.
 */
export function useRenameToast() {
  const { t } = useI18n();

  /** Outside HA's registry nothing is renamed, so nothing is asked. */
  async function read(entry: Entry): Promise<Read> {
    if (!entry.isInRegistry) return [null, false];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const givenUp = new Promise<Read>((resolve) => {
      timer = setTimeout(() => resolve([null, false]), ASK_MAX_MS);
    });
    const isFlow = FLOW_KINDS.includes(entry.kind);
    const asked = Promise.all([
      fetchNameInFile(entry.entityId).catch(() => null),
      isFlow
        ? fetchRunning([entry.entityId])
            .then((running) => running.includes(entry.entityId))
            .catch(() => false)
        : false,
    ]);
    return Promise.race([asked, givenUp]).finally(() => clearTimeout(timer));
  }

  /** Reads what the file will do, then gives the text for the toast after the rename. */
  async function prepare(entry: Entry): Promise<RenameToastText> {
    const [file, isRunning] = await read(entry);
    return (name) => {
      // From YAML, HA may have loaded no name (a helper without `name`): none is claimed then
      const kept = file?.reason === "yaml" ? file.alias : (file?.alias ?? entry.name);
      if (file?.status === "kept" && kept !== null) {
        return t("toast.renamedKeepsFile", { alias: kept });
      }
      if (file && isRunning && writesFile(file, name)) return t("toast.renamedRunStopped");
      return t("toast.renamedEntry", { name });
    };
  }

  return { prepare };
}
