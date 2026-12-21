import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";

/** One entry of HA's `blueprint/list`: the header of a file, or why HA could not load it. */
export type HaBlueprintEntry = { metadata?: Record<string, unknown>; error?: string };

export type BlueprintRef = { domain: BlueprintDomain; path: string };

export type SaveBlueprintOptions = BlueprintRef & {
  /** Only YAML HomeAce wrote itself (`checkBlueprintText` / `checkRecipe`). */
  yaml: string;
  /** Already cut (`storedSourceUrl`); HA writes it over the text's own `source_url`. */
  sourceUrl?: string | null;
  /** HA refuses an existing path without it; HomeAce sends it only after asking. */
  allowOverride: boolean;
};

export type SubstituteOptions = BlueprintRef & { input: Record<string, unknown> };

/** Lists of steps as HA would load them; one left out is not checked. */
export type ValidateOptions = { triggers?: unknown; conditions?: unknown; actions?: unknown };

/** A formula HA renders once with these variables; nothing keeps running. */
export type NamesOptions = { names: string[]; variables: Record<string, unknown> };

/** HA's verdict on one list, and its reason when it refuses it. */
export type ListVerdict = { valid: boolean; error?: string | null };

export interface BlueprintRepository {
  /** Every blueprint of a domain by path (`blueprint/list`). */
  list(domain: BlueprintDomain): Promise<Record<string, HaBlueprintEntry>>;
  /** The blueprint's body filled with these values, as HA does it (`blueprint/substitute`). */
  substitute(options: SubstituteOptions): Promise<Record<string, unknown>>;
  /** Writes a blueprint file below `blueprints/<domain>/` (`blueprint/save`). */
  save(options: SaveBlueprintOptions): Promise<void>;
  /** Deletes the file; HA refuses while an automation or script uses it (`blueprint/delete`). */
  delete(ref: BlueprintRef): Promise<void>;
  /** The automations or scripts made from it, by entity ID (`search/related`). */
  users(ref: BlueprintRef): Promise<string[]>;
  /** Whether HA would load these steps (`validate_config`), by list; writes nothing. */
  validate(options: ValidateOptions): Promise<Record<string, ListVerdict>>;
  /** The names HA's templates do not know (`render_template` of `x is defined`, reads no state). */
  unknownNames(options: NamesOptions): Promise<string[]>;
  /** HA's version ("2026.12.0"); "" when HA does not say (`get_config`). */
  haVersion(): Promise<string>;
}
