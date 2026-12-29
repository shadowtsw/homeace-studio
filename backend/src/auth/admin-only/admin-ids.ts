import { isRecord } from "../../common/utils/record";

/** HA's group of administrators (`homeassistant/auth/const.py`, GROUP_ID_ADMIN). */
const ADMIN_GROUP = "system-admin";

/** The only four fields of a HA user that are read; everything else in the answer is left alone. */
type ReadUser = { id: string; isOwner: boolean; isActive: boolean; groupIds: unknown[] };

export type AdminIds = {
  ids: ReadonlySet<string>;
  /** Users whose record had an unexpected form; none of them counts as an administrator. */
  unreadableCount: number;
};

function readUser(value: unknown): ReadUser | null {
  if (!isRecord(value)) return null;
  const { id, is_owner: isOwner, is_active: isActive, group_ids: groupIds } = value;
  if (typeof id !== "string" || id.trim() === "") return null;
  if (typeof isOwner !== "boolean" || typeof isActive !== "boolean") return null;
  if (!Array.isArray(groupIds)) return null;

  return { id, isOwner, isActive, groupIds: groupIds as unknown[] };
}

/**
 * The IDs of HA's active administrators, from the answer to `config/auth/list`. The same rule as
 * HA's own `is_admin`: the owner, or somebody in the administrators' group; always only while active.
 *
 * @returns null when the answer has not the expected form. HA always has an active owner, so a list
 *   without a single administrator is not believed either.
 */
export function adminIdsFrom(answer: unknown): AdminIds | null {
  if (!Array.isArray(answer)) return null;

  const users = answer.map(readUser);
  const ids = new Set(
    users
      .filter((user) => user !== null)
      .filter((user) => user.isActive && (user.isOwner || user.groupIds.includes(ADMIN_GROUP)))
      .map((user) => user.id),
  );
  if (ids.size === 0) return null;

  return { ids, unreadableCount: users.filter((user) => user === null).length };
}
