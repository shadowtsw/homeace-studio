import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";
import { helperFitCountsFor, helperCandidatesFor } from "@/utils/blueprints/fillCandidates";
import { withEntryFolders } from "@/utils/entries/entryFolders";

const entity = (entityId: string, categoryPath: string | null = null): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0] ?? "",
    state: "on",
    unit: null,
    areaId: null,
    categoryPath,
  }) as EntityOption;

describe("withEntryFolders", () => {
  it("takes the folder of the entry for scripts and scenes, which the backend reads as none", () => {
    const result = withEntryFolders(
      [entity("script.evening"), entity("light.lamp", "House")],
      [{ entityId: "script.evening", categoryPath: "House/Terrace" }],
    );

    expect(result[0]?.categoryPath).toBe("House/Terrace");
    expect(result[1]?.categoryPath).toBe("House");
  });

  it("counts and lists a script in its folder and in the folders above it", () => {
    const entities = withEntryFolders(
      [entity("script.evening")],
      [{ entityId: "script.evening", categoryPath: "House/Terrace" }],
    );
    const counts = helperFitCountsFor({ domains: ["script"], entities });
    const list = helperCandidatesFor({
      domains: ["script"],
      entities,
      scope: { kind: "folder", path: "House/Terrace" },
      search: "",
    });

    expect(counts.folder("House/Terrace")).toBe(1);
    expect(counts.folder("House")).toBe(1);
    expect(counts.folder(null)).toBe(0);
    expect(list.here.map((row) => row.id)).toEqual(["script.evening"]);
  });

  it("leaves the list as it is when nothing differs", () => {
    const list = [entity("light.lamp", "House")];

    expect(withEntryFolders(list, [])[0]).toBe(list[0]);
  });
});
