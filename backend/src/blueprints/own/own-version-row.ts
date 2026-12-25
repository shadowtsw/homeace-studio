import type { OwnVersionRow } from "./own-blueprints.model";
import { OWN_VERSION_SOURCE, type OwnVersion } from "./own-history";

/**
 * One version as the tab "Versionen" lists it, without the recipe: only the marks it has, so
 * `isTimeUnknown` for one built from a file in HA or kept from a change outside HomeAce (Fund 119:
 * when it was saved is not known). Outside versions kept before 0.17.3 have no flag in the file, so
 * their source decides when the row is read.
 */
export function versionRow(
  version: OwnVersion,
  { path, users }: Pick<OwnVersionRow, "path" | "users">,
): OwnVersionRow {
  const { number, at, note } = version;
  const row: OwnVersionRow = { number, at, note, path, users };
  if (version.user) row.user = version.user;
  if (version.source) row.source = version.source;
  if (version.isTimeUnknown === true || version.source === OWN_VERSION_SOURCE.outside) {
    row.isTimeUnknown = true;
  }
  return row;
}
