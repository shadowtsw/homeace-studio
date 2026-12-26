import { describe, expect, it } from "vitest";

import type { FillRow } from "../fillCandidates";
import { limitGroups, orderFillRows, startingHome } from "../fillOrder";

const row = (id: string, areaId: string | null, folder: string | null): FillRow => ({
  id,
  name: id,
  areaId,
  folder,
  isDevice: false,
});
const NAMES: Record<string, string> = { kitchen: "Küche", bath: "Bad", hall: "Flur", own: "Eigen" };
const nameOf = (areaId: string): string => NAMES[areaId] ?? areaId;
const keysOf = (groups: { key: string }[]): string[] => groups.map((group) => group.key);

const rows = [
  row("far", "kitchen", "Zeta"),
  row("sibling", "bath", "House/Garden"),
  row("other-no-folder", "bath", null),
  row("parent", "hall", "House"),
  row("sub", "hall", "House/Terrace/Corner"),
  row("own", "hall", "House/Terrace"),
  row("own-area-no-folder", "own", null),
  row("no-area-no-folder", null, null),
  row("uncle", "bath", "Other/Deep"),
];

describe("orderFillRows, view Ordner (0.17.1, Fund 53)", () => {
  const groups = orderFillRows({
    rows,
    view: "folders",
    home: { areaId: "own", folder: "House/Terrace" },
    nameOf,
  });

  it("goes from the own folder outwards", () => {
    expect(keysOf(groups)).toEqual([
      "House/Terrace", // the own folder
      "House/Terrace/Corner", // its subfolder
      "area:own", // things without a folder of the own area
      "House", // one level up: what lies directly there
      "House/Garden", // its neighbours
      "Other/Deep", // the other folders by name
      "Zeta",
      "area:bath", // the rest without a folder, by area
      "area:", // without area last
    ]);
  });

  it("names things without a folder by their area", () => {
    expect(groups.find((group) => group.key === "area:bath")).toMatchObject({
      isWithoutFolder: true,
      areaId: "bath",
      folder: null,
    });
  });

  it("starts with things without a folder of the own area when the own place has no folder", () => {
    const result = orderFillRows({
      rows,
      view: "folders",
      home: { areaId: "own", folder: null },
      nameOf,
    });

    expect(keysOf(result).slice(0, 3)).toEqual(["area:own", "House", "House/Garden"]);
  });
});

describe("orderFillRows, view Bereiche", () => {
  it("puts the own area first, the others by name, no area last", () => {
    const groups = orderFillRows({
      rows,
      view: "areas",
      home: { areaId: "hall", folder: "House/Terrace" },
      nameOf,
    });

    expect(keysOf(groups)).toEqual(["area:hall", "area:bath", "area:own", "area:kitchen", "area:"]);
  });
});

describe("limitGroups", () => {
  it("cuts after sorting, so the own place stays and the far end falls away", () => {
    const many = [
      ...Array.from({ length: 200 }, (_, index) => row(`far-${index}`, "kitchen", "Zeta")),
      row("mine", "own", "House/Terrace"),
    ];
    const ordered = orderFillRows({
      rows: many,
      view: "folders",
      home: { areaId: "own", folder: "House/Terrace" },
      nameOf,
    });
    const cut = limitGroups(ordered, 150);

    expect(cut[0]?.rows.map((item) => item.id)).toEqual(["mine"]);
    expect(cut.flatMap((group) => group.rows)).toHaveLength(150);
  });
});

describe("startingHome", () => {
  const home = { areaId: "own", folder: "House/Terrace" };

  it("keeps the own place when the navigation folder holds it", () => {
    expect(startingHome({ home, folder: "House" })).toBe(home);
  });

  it("begins at the chosen folder when the own place is not inside it", () => {
    expect(startingHome({ home, folder: "Other" })).toEqual({ areaId: "own", folder: "Other" });
  });

  it("keeps the own place when no folder is chosen", () => {
    expect(startingHome({ home, folder: undefined })).toBe(home);
  });
});

describe("orderFillRows: the size of a head and the folder of a device (0.17.1, Nachprüfung D3 and D5)", () => {
  it("a group cut by the limit still says how many things it holds", () => {
    const many = Array.from({ length: 10 }, (_, index) => row(`z${index}`, "hall", "Zeta"));
    const groups = limitGroups(
      orderFillRows({
        rows: [row("a", "hall", "House"), ...many],
        view: "folders",
        home: { areaId: null, folder: "House" },
        nameOf,
      }),
      4,
    );

    expect(groups.map((group) => [group.key, group.rows.length, group.total])).toEqual([
      ["House", 1, 1],
      ["Zeta", 3, 10],
    ]);
  });

  it("a device with folders on both sides stands in the one nearest to the own place", () => {
    const device: FillRow = {
      ...row("dev", "hall", "Zeta/Deep/X"),
      isDevice: true,
      folders: ["Zeta/Deep/X", "House/Terrace"],
    };
    const groups = orderFillRows({
      rows: [device],
      view: "folders",
      home: { areaId: null, folder: "House/Terrace" },
      nameOf,
    });

    expect(keysOf(groups)).toEqual(["House/Terrace"]);
  });

  it("without a folder near the own place the deepest one counts", () => {
    const device: FillRow = {
      ...row("dev", "hall", "Zeta/Deep/X"),
      isDevice: true,
      folders: ["Zeta/Deep/X", "Zeta"],
    };
    const groups = orderFillRows({
      rows: [device],
      view: "folders",
      home: { areaId: null, folder: "House/Terrace" },
      nameOf,
    });

    expect(keysOf(groups)).toEqual(["Zeta/Deep/X"]);
  });
});
