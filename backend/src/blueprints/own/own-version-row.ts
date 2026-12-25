import type { OwnVersionRow } from "./own-blueprints.model";
import type { OwnVersion } from "./own-history";

/**
 * One version as the tab "Versionen" lists it, without the recipe: only the marks it has, so
 * `isTimeUnknown` only for one built from a file in HA (Fund 119: when it was saved is not known).
 */
export function versionRow(
  version: OwnVersion,
  { path, users }: Pick<OwnVersionRow, "path" | "users">,
): OwnVersionRow {
  const { number, at, note } = version;
  const row: OwnVersionRow = { number, at, note, path, users };
  if (version.user) row.user = version.user;
  if (version.source) row.source = version.source;
  if (version.isTimeUnknown === true) row.isTimeUnknown = true;
  return row;
}
