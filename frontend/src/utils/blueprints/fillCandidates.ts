import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { deviceFits, entityFits, readThingFilter } from "@/core/blueprints/import/selectors";
import { CATEGORY_FILTER } from "@/constants/entries";
import type { DeviceOption } from "@/services/blueprintsService";
import type { BlockSection, EditorCatalog, EntityOption } from "@/types/editor";
import { areaOfFilter } from "@/utils/entries/entryFilter";
import { entityFit } from "@/utils/flow/entityBlocks";

/**
 * What the list column offers for the marked ingredient while filling in (0.17 scene A3, dummy
 * version 74): "Ein Klick markiert. Die Liste zeigt, was hinein kann. Links grenzt du ein."
 */

/** Where the navigation narrows the list to: everything, one area, or one folder. */
export type FillScope =
  | { kind: "all" }
  | { kind: "area"; areaId: string | null }
  | { kind: "folder"; path: string | null };

/** The navigation's pick as a scope; special nodes (Alle, Favoriten, Blueprints …) narrow nothing. */
export function scopeOf(category: string): FillScope {
  const areaId = areaOfFilter(category);
  if (areaId !== undefined) return { kind: "area", areaId };
  if (category === CATEGORY_FILTER.uncategorized) return { kind: "folder", path: null };
  if (category.startsWith("__")) return { kind: "all" };
  return { kind: "folder", path: category };
}

export type FillRow = {
  id: string;
  name: string;
  areaId: string | null;
  isDevice: boolean;
  /** What a helper holds right now, for a value ("21 °C"). */
  state?: string;
};

export type FillCandidates = {
  /** What fits, where the navigation points. */
  here: FillRow[];
  /** What fits and belongs to no room and no folder: always shown below (persons, weather …). */
  loose: FillRow[];
  /** What does not fit, where the navigation points; only on request. */
  others: FillRow[];
  /** Everything that fits, anywhere (for "Überall zeigen (n)"). */
  fitCount: number;
};

const inFolder = (categoryPath: string | null, path: string | null): boolean =>
  path === null
    ? categoryPath === null
    : categoryPath === path || (categoryPath?.startsWith(`${path}/`) ?? false);

export function candidatesFor({
  ingredient,
  entities,
  devices,
  home,
  scope,
  search,
}: {
  ingredient: Ingredient;
  entities: readonly EntityOption[];
  devices: readonly DeviceOption[];
  home: HomeFacts;
  scope: FillScope;
  search: string;
}): FillCandidates {
  const words = search.trim().toLocaleLowerCase();
  const named = (name: string): boolean => !words || name.toLocaleLowerCase().includes(words);
  const filter = readThingFilter(ingredient.selector);

  if (ingredient.selector.kind === "device") {
    const facts = new Map(home.devices.map((device) => [device.id, device]));
    const folderOf = (id: string): (string | null)[] =>
      entities.filter((entity) => entity.deviceId === id).map((entity) => entity.categoryPath);
    const rows = devices
      .filter((device) => named(device.name))
      .map((device) => {
        const fact = facts.get(device.deviceId);
        return {
          row: { id: device.deviceId, name: device.name, areaId: device.areaId, isDevice: true },
          fits: fact ? deviceFits(fact, filter) : false,
          isHere:
            scope.kind === "all" ||
            (scope.kind === "area"
              ? device.areaId === scope.areaId
              : folderOf(device.deviceId).some((path) => inFolder(path, scope.path))),
          isLoose: device.areaId === null,
        };
      });
    return split(rows, scope);
  }

  const facts = new Map(home.entities.map((entity) => [entity.entityId, entity]));
  const rows = entities
    .filter((entity) => named(entity.name) || named(entity.entityId))
    .map((entity) => {
      const fact = facts.get(entity.entityId);
      return {
        row: { id: entity.entityId, name: entity.name, areaId: entity.areaId, isDevice: false },
        fits: fact ? entityFits(fact, filter) : false,
        isHere:
          scope.kind === "all" ||
          (scope.kind === "area"
            ? entity.areaId === scope.areaId
            : inFolder(entity.categoryPath, scope.path)),
        isLoose: entity.areaId === null && entity.categoryPath === null,
      };
    });
  return split(rows, scope);
}

/**
 * Helpers for a value (rest point 5, dummy `HELPS`): the kinds that fit, value helpers first, then
 * sensors. Nothing else is offered, so there is no "Auch zeigen, was nicht passt".
 */
export function helperCandidatesFor({
  domains,
  entities,
  scope,
  search,
}: {
  domains: readonly string[];
  entities: readonly EntityOption[];
  scope: FillScope;
  search: string;
}): FillCandidates {
  const words = search.trim().toLocaleLowerCase();
  const named = (name: string): boolean => !words || name.toLocaleLowerCase().includes(words);
  const helpersFirst = (entity: EntityOption): number =>
    entity.domain.startsWith("input_") ? 0 : 1;
  const rows = [...entities]
    .filter((entity) => domains.includes(entity.domain))
    .filter((entity) => named(entity.name) || named(entity.entityId))
    .sort((a, b) => helpersFirst(a) - helpersFirst(b))
    .map((entity) => ({
      row: {
        id: entity.entityId,
        name: entity.name,
        areaId: entity.areaId,
        isDevice: false,
        state: entity.unit ? `${entity.state} ${entity.unit}` : entity.state,
      },
      fits: true,
      isHere:
        scope.kind === "all" ||
        (scope.kind === "area"
          ? entity.areaId === scope.areaId
          : inFolder(entity.categoryPath, scope.path)),
      isLoose: entity.areaId === null && entity.categoryPath === null,
    }));
  return split(rows, scope);
}

/** The section of the flow a place for own steps is; null for any other ingredient. */
export function slotSectionOf(ingredient: Pick<Ingredient, "selector">): BlockSection | null {
  const kind = ingredient.selector.kind;
  return kind === "action" || kind === "condition" || kind === "trigger" ? kind : null;
}

/**
 * What can become a step in a place for own steps (0.17.0, Fund 21): the entities the flow editor
 * turns into a block of this kind (the same test as dropping them onto the place). Scripts and
 * scenes come first.
 */
function stepEntities({
  section,
  entities,
  catalog,
}: {
  section: BlockSection;
  entities: readonly EntityOption[];
  catalog: EditorCatalog | null;
}): EntityOption[] {
  const isFirst = (entity: EntityOption): boolean =>
    entity.domain === "script" || entity.domain === "scene";
  return entities
    .filter((entity) => "choices" in entityFit({ entity, section, catalog, place: "lane" }))
    .sort((a, b) => Number(!isFirst(a)) - Number(!isFirst(b)));
}

/**
 * The list for a place for own steps: scripts, scenes and devices that become a step of its kind.
 * Nothing else is offered (like helpers), so there is no "Auch zeigen, was nicht passt".
 */
export function stepCandidatesFor({
  section,
  entities,
  catalog,
  scope,
  search,
}: {
  section: BlockSection;
  entities: readonly EntityOption[];
  catalog: EditorCatalog | null;
  scope: FillScope;
  search: string;
}): FillCandidates {
  const words = search.trim().toLocaleLowerCase();
  const named = (name: string): boolean => !words || name.toLocaleLowerCase().includes(words);
  const rows = stepEntities({ section, entities, catalog })
    .filter((entity) => named(entity.name) || named(entity.entityId))
    .map((entity) => ({
      row: { id: entity.entityId, name: entity.name, areaId: entity.areaId, isDevice: false },
      fits: true,
      isHere:
        scope.kind === "all" ||
        (scope.kind === "area"
          ? entity.areaId === scope.areaId
          : inFolder(entity.categoryPath, scope.path)),
      isLoose: entity.areaId === null && entity.categoryPath === null,
    }));
  return split(rows, scope);
}

/** The navigation's counts while a place for own steps is marked: what can become a step. */
export function stepFitCountsFor({
  section,
  entities,
  catalog,
}: {
  section: BlockSection;
  entities: readonly EntityOption[];
  catalog: EditorCatalog | null;
}): FitCounts {
  return countsOf(
    stepEntities({ section, entities, catalog }).map((entity) => ({
      folders: [entity.categoryPath],
      areaId: entity.areaId,
    })),
  );
}

function split(
  rows: { row: FillRow; fits: boolean; isHere: boolean; isLoose: boolean }[],
  scope: FillScope,
): FillCandidates {
  const fitting = rows.filter((item) => item.fits);
  return {
    here: fitting.filter((item) => item.isHere).map((item) => item.row),
    loose:
      scope.kind === "all"
        ? []
        : fitting.filter((item) => !item.isHere && item.isLoose).map((item) => item.row),
    others: rows.filter((item) => !item.fits && item.isHere).map((item) => item.row),
    fitCount: fitting.length,
  };
}

/** How many fitting things lie in a folder (with its subfolders) or an area; for the navigation. */
export type FitCounts = {
  total: number;
  /** null: in no folder. */
  folder: (path: string | null) => number;
  /** null: in no area. */
  area: (areaId: string | null) => number;
};

/**
 * While a thing is marked, the navigation counts only what fits (dummy version 74): every folder and
 * area says how many of the fitting things lie there. A device counts in the folders of its entities.
 */
export function fitCountsFor({
  ingredient,
  entities,
  devices,
  home,
}: {
  ingredient: Ingredient;
  entities: readonly EntityOption[];
  devices: readonly DeviceOption[];
  home: HomeFacts;
}): FitCounts {
  const filter = readThingFilter(ingredient.selector);
  const fitting: { folders: (string | null)[]; areaId: string | null }[] = [];

  if (ingredient.selector.kind === "device") {
    const facts = new Map(home.devices.map((device) => [device.id, device]));
    for (const device of devices) {
      const fact = facts.get(device.deviceId);
      if (!fact || !deviceFits(fact, filter)) continue;
      const folders = entities
        .filter((entity) => entity.deviceId === device.deviceId)
        .map((entity) => entity.categoryPath);
      fitting.push({ folders: [...new Set(folders)], areaId: device.areaId });
    }
  } else {
    const facts = new Map(home.entities.map((entity) => [entity.entityId, entity]));
    for (const entity of entities) {
      const fact = facts.get(entity.entityId);
      if (fact && entityFits(fact, filter)) {
        fitting.push({ folders: [entity.categoryPath], areaId: entity.areaId });
      }
    }
  }

  return countsOf(fitting);
}

/** The navigation's counts while a value that takes a helper is marked: the fitting helpers. */
export function helperFitCountsFor({
  domains,
  entities,
}: {
  domains: readonly string[];
  entities: readonly EntityOption[];
}): FitCounts {
  return countsOf(
    entities
      .filter((entity) => domains.includes(entity.domain))
      .map((entity) => ({ folders: [entity.categoryPath], areaId: entity.areaId })),
  );
}

function countsOf(fitting: { folders: (string | null)[]; areaId: string | null }[]): FitCounts {
  return {
    total: fitting.length,
    folder: (path) =>
      fitting.filter((item) => item.folders.some((folder) => inFolder(folder, path))).length,
    area: (areaId) => fitting.filter((item) => item.areaId === areaId).length,
  };
}

/** A long list grows past this many rows: then it groups by area and the hint shows. */
export const LONG_FILL_LIST = 12;

export type AreaGroup = { areaId: string | null; rows: FillRow[] };

/**
 * A long list in groups by area (0.17-Fund 5), like "Gehört zu keinem Raum": the area of the new
 * entry (card "Ort") first, then the others by name, things in no area last. Order inside a group
 * stays as it was.
 *
 * @example groupByArea({ rows, firstAreaId: "kitchen", nameOf }) // [{ areaId: "kitchen", rows }, …, { areaId: null, rows }]
 */
export function groupByArea({
  rows,
  firstAreaId,
  nameOf,
}: {
  rows: readonly FillRow[];
  firstAreaId: string | null;
  nameOf: (areaId: string) => string;
}): AreaGroup[] {
  const byArea = new Map<string | null, FillRow[]>();
  for (const row of rows) {
    const list = byArea.get(row.areaId);
    if (list) list.push(row);
    else byArea.set(row.areaId, [row]);
  }
  const rank = (areaId: string | null): number =>
    areaId === null ? 2 : areaId === firstAreaId ? 0 : 1;
  return [...byArea.entries()]
    .map(([areaId, list]) => ({ areaId, rows: list }))
    .sort(
      (a, b) =>
        rank(a.areaId) - rank(b.areaId) ||
        (a.areaId && b.areaId ? nameOf(a.areaId).localeCompare(nameOf(b.areaId)) : 0),
    );
}
