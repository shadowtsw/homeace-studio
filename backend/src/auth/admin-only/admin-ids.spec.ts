import { adminIdsFrom } from "./admin-ids";

/** A user as HA 2025.8 and 2026.12 list it. */
function user(id: string, changes: Record<string, unknown> = {}) {
  return {
    id,
    username: null,
    name: id,
    is_owner: false,
    is_active: true,
    local_only: false,
    system_generated: false,
    group_ids: ["system-users"],
    credentials: [],
    ...changes,
  };
}

const OWNER = user("owner", { is_owner: true, group_ids: [] });

function idsOf(answer: unknown): string[] | null {
  const read = adminIdsFrom(answer);
  return read && [...read.ids];
}

describe("adminIdsFrom", () => {
  it("names the owner and everybody in the administrators' group", () => {
    const admin = user("admin", { group_ids: ["system-users", "system-admin"] });

    expect(idsOf([OWNER, admin, user("guest")])).toEqual(["owner", "admin"]);
  });

  it("leaves out who is no administrator: users, read only, no group", () => {
    const others = [
      user("user"),
      user("reader", { group_ids: ["system-read-only"] }),
      user("none", { group_ids: [] }),
    ];

    expect(idsOf([OWNER, ...others])).toEqual(["owner"]);
  });

  it("leaves out inactive administrators, an inactive owner too", () => {
    const inactive = { is_active: false, group_ids: ["system-admin"] };
    const answer = [
      OWNER,
      user("admin", inactive),
      user("old-owner", { ...inactive, is_owner: true }),
    ];

    expect(idsOf(answer)).toEqual(["owner"]);
  });

  it("believes only the exact values, nothing that merely looks like yes", () => {
    const answer = [
      OWNER,
      user("a", { is_owner: "true" }),
      user("b", { is_owner: 1 }),
      user("c", { is_active: "yes", group_ids: ["system-admin"] }),
      user("d", { group_ids: "system-admin" }),
      user("e", { group_ids: ["SYSTEM-ADMIN"] }),
      user("f", { group_ids: [["system-admin"]] }),
      user(" ", { is_owner: true }),
      { ...user("g", { is_owner: true }), id: 7 },
      null,
      "h",
    ];

    expect(idsOf(answer)).toEqual(["owner"]);
    expect(adminIdsFrom(answer)?.unreadableCount).toBe(8);
  });

  it.each([
    ["nothing", null],
    ["an object", { users: [OWNER] }],
    ["an empty list", []],
    ["a list without any administrator", [user("user")]],
    ["a list of something else", ["owner"]],
  ])("does not believe %s", (_name, answer) => {
    expect(adminIdsFrom(answer)).toBeNull();
  });
});
