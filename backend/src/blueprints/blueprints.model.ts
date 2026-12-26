import type {
  BlueprintDomain,
  GateProblem,
  GateTexts,
} from "../core/blueprints/import/blueprintFormat";
import type { FlowActions } from "../core/blueprints/import/flowActions";
import type { Look } from "../core/blueprints/import/haveALook";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import type { ReservedFolder } from "./blueprints.constants";
import type { VersionMark } from "./own/own-version-marks";

/** One blueprint HA has installed, as the list shows it. Texts are plain text, never markup. */
export type BlueprintSummary = {
  domain: BlueprintDomain;
  /** Below `blueprints/<domain>/`, as HA names it: `homeace/motion_light.yaml`. */
  path: string;
  name: string;
  description: string;
  author: string;
  sourceUrl: string;
  inputCount: number;
  /** Made in HomeAce: in the `homeace/` folder. */
  isOwn: boolean;
  /** HA could not load the file (its reason, plain text); null when it is fine. */
  error: string | null;
};

/** A row of the list: the summary and the automations or scripts made from it, by entity ID. */
export type BlueprintListRow = BlueprintSummary & {
  users: string[];
  /**
   * The file is not there, but automations or scripts still name it and stand still (group "Nicht
   * nutzbar", "fehlt"). Name is the file name, the rest is empty.
   */
  isMissing?: boolean;
  /** A missing frozen copy: the main file of its blueprint. */
  copyOf?: string;
  /**
   * Own blueprints: the version this file holds (E3 b). A frozen copy names its main file; the app
   * shows it under that blueprint, not as a row of its own.
   */
  version?: VersionMark;
};

/**
 * A checked blueprint as a recipe with the actions its flow calls (powerful ones marked) and the
 * lines of "Schau drauf", or why HomeAce does not take it.
 */
export type CheckedBlueprint =
  | { isOk: true; recipe: Recipe; text: GateTexts; actions: FlowActions; looks: Look[] }
  | { isOk: false; problems: GateProblem[] };

/**
 * An installed blueprint read through HA, shown as a recipe (scene A2). `fileHash`: the file as
 * HA handed it back (null when HomeAce cannot read it); an own blueprint's draft keeps it, and the
 * save plan tells by it whether the file changed since (R36-1, R36-2).
 */
export type BlueprintView = {
  summary: BlueprintSummary;
  checked: CheckedBlueprint;
  fileHash?: string | null;
};

/** A text from outside (file, link, pasted) after the check, before anything is saved (scene A5). */
export type ImportPreview = CheckedBlueprint & {
  /** Where it would be saved, and whether a blueprint is there already. */
  suggestedPath?: string;
  exists?: boolean;
  /** When `exists`: the blueprint that is there already, for "Ersetzen" (asked first). */
  existingPath?: string;
  /** When `exists`: where the one there came from (its `source_url`, "" when it names none). */
  existingSourceUrl?: string;
  /**
   * When `exists`: its lines of "Schau drauf", so "Ersetzen" can show what the new version brings;
   * null when HomeAce cannot read it.
   */
  existingLooks?: Look[] | null;
  /**
   * The author names a folder that is not for imports (`homeassistant`, `homeace`), so it goes to
   * `imported/`; the preview says so before saving.
   */
  reservedFolder?: ReservedFolder;
};
