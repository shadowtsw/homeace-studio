import { randomUUID } from "node:crypto";

import {
  MAX_DESCRIPTION_LENGTH,
  MAX_INPUTS,
  MAX_NAME_LENGTH,
  MAX_TREE_DEPTH,
  type BlueprintDomain,
} from "../core/blueprints/import/blueprintFormat";
import { storedSourceUrl } from "../core/blueprints/import/sourceUrl";
import {
  hasOwn,
  inputRef,
  isRecord,
  own,
  plainText,
  type Raw,
} from "../core/blueprints/import/tree";
import type { BlueprintCheck } from "./check/blueprint-check";
import { isOwnPath } from "./blueprint-paths";
import { HA_REASON_MAX_LENGTH } from "./blueprints.constants";
import type { BlueprintSummary, CheckedBlueprint } from "./blueprints.model";
import type { HaBlueprintEntry } from "./repositories/blueprint.repository";

/** The list row of one blueprint from HA's `blueprint/list`; foreign texts as plain text. */
export function summaryOf({
  domain,
  path,
  entry,
}: {
  domain: BlueprintDomain;
  path: string;
  entry: HaBlueprintEntry;
}): BlueprintSummary {
  const metadata = isRecord(entry.metadata) ? entry.metadata : {};
  const sourceUrl = own(metadata, "source_url");
  const hasError = typeof entry.error === "string" || !isRecord(entry.metadata);

  return {
    domain,
    path,
    name: plainText({ text: own(metadata, "name"), maxLength: MAX_NAME_LENGTH }) || path,
    description: plainText({
      text: own(metadata, "description"),
      maxLength: MAX_DESCRIPTION_LENGTH,
      isMultiline: true,
    }),
    author: plainText({ text: own(metadata, "author"), maxLength: MAX_NAME_LENGTH }),
    // Only the host is shown; the link is cut like every kept one, so no token leaves the backend
    sourceUrl: typeof sourceUrl === "string" ? (storedSourceUrl(sourceUrl) ?? "") : "",
    inputCount: inputKeysOf(own(metadata, "input")).length,
    isOwn: isOwnPath(path),
    error: hasError
      ? plainText({ text: entry.error, maxLength: HA_REASON_MAX_LENGTH, isMultiline: true }) || "?"
      : null,
  };
}

/** The keys of every input, also those inside sections, at most `MAX_INPUTS`. */
export function inputKeysOf(input: unknown): string[] {
  if (!isRecord(input)) return [];
  const keys: string[] = [];
  for (const [key, definition] of Object.entries(input)) {
    const inner = isRecord(definition) && hasOwn(definition, "input") ? definition.input : null;
    if (isRecord(inner)) keys.push(...Object.keys(inner));
    else keys.push(key);
  }
  return keys.slice(0, MAX_INPUTS);
}

/**
 * HA has no command that reads an installed blueprint, so HomeAce asks `blueprint/substitute` with a
 * marker for every input and turns the markers back into `!input` places. An input HA hides by
 * `visible` comes back as its default; `markerRounds` asks again for those (marker-rounds.ts).
 */
export function createMarkers(keys: string[]): {
  input: Raw;
  /** The body with `!input` places; null when it is nested deeper than the gate allows. */
  restore: (body: unknown) => unknown;
} {
  const nonce = randomUUID();
  const keyOf = new Map(keys.map((key) => [`homeace-input-${nonce}-${key}`, key]));
  const input = Object.fromEntries([...keyOf].map(([marker, key]) => [key, marker]));

  class TooDeep extends Error {}
  const restoreAt = (value: unknown, depth: number): unknown => {
    if (depth > MAX_TREE_DEPTH) throw new TooDeep();
    if (typeof value === "string") {
      const key = keyOf.get(value);
      return key === undefined ? value : inputRef(key);
    }
    if (Array.isArray(value)) return value.map((item) => restoreAt(item, depth + 1));
    if (isRecord(value)) {
      const copy: Raw = {};
      for (const key of Object.keys(value)) copy[key] = restoreAt(value[key], depth + 1);
      return copy;
    }
    return value;
  };
  const restore = (body: unknown): unknown => {
    try {
      return restoreAt(body, 0);
    } catch (error) {
      if (error instanceof TooDeep) return null;
      throw error;
    }
  };
  return { input, restore };
}

/** The check's answer for the frontend: without the written YAML, which only HA gets. */
export function toChecked(check: BlueprintCheck): CheckedBlueprint {
  if (!check.isOk) return { isOk: false, problems: check.problems };
  const { recipe, text, actions, looks } = check;
  return { isOk: true, recipe, text, actions, looks };
}
