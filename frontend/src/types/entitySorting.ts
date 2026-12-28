/** Mirrors backend/src/entity-sorting/entity-sorting.model.ts (docs/api.md). */
import type { EntryKind } from "./entry";

export type SortingConditionType =
  | "label"
  | "area"
  | "floor"
  | "manufacturer"
  | "integration"
  | "domain"
  | "deviceClass"
  | "nameContains";

/** Area and floor hold ids, a label its name (as the context lists labels); the rest plain values. */
export type SortingCondition = { type: SortingConditionType; value: string };

/** All conditions must match. The target may hold `{area}` and `{floor}`. */
export type SortingRule = { conditions: SortingCondition[]; target: string };

export type SortingRejection = { bundleKey: string; paths: string[] };

export type SortingRunMove = { entityId: string; from: string | null; to: string | null };

export type SortingRun = { runId: string; at: string; moves: SortingRunMove[] };

export type EntitySortingMemory = {
  rules: SortingRule[];
  rejected: SortingRejection[];
  ignored: string[];
  /** Where new area folders go: "" top level, a path, or null to let the tool pick. */
  areaParent: string | null;
  lastRun: SortingRun | null;
};

export type SortingEntity = {
  entityId: string;
  /** HA's own ID of it; sent along, as another one may have its entity ID when it is moved. */
  registryId?: string;
  name: string;
  domain: string;
  deviceId: string | null;
  areaId: string | null;
  deviceClass: string | null;
  entityCategory: "config" | "diagnostic" | null;
  integration: string | null;
  labels: string[];
  categoryPath: string | null;
  isDisabled: boolean;
  isHidden: boolean;
  isInRegistry: boolean;
};

export type SortingDevice = {
  deviceId: string;
  name: string;
  areaId: string | null;
  manufacturer: string | null;
  model: string | null;
  isService: boolean;
};

export type SortingArea = { areaId: string; name: string; floorId: string | null };

export type SortingFloor = { floorId: string; name: string };

export type SortingRole = "trigger" | "condition" | "action" | "member" | "value" | "call";

export type SortingFlow = {
  entityId: string;
  name: string;
  kind: EntryKind;
  categoryPath: string | null;
  uses: { entityId: string; roles: SortingRole[] }[];
};

/** An automation, script, scene or helper; only used to say when a rule matches one. */
export type SortingEntryInfo = {
  entityId: string;
  name: string;
  kind: EntryKind;
  categoryPath: string | null;
  labels: string[];
  areaId: string | null;
};

export type SortingContext = {
  entities: SortingEntity[];
  devices: SortingDevice[];
  areas: SortingArea[];
  floors: SortingFloor[];
  integrations: Record<string, string>;
  flows: SortingFlow[];
  entries: SortingEntryInfo[];
  folders: string[];
  /** Entry kinds, "entity" or "empty" per folder; scenes-only folders say nothing about devices. */
  folderKinds: Record<string, string[]>;
  memory: EntitySortingMemory;
};

export type EntityMoveStatus = "moved" | "unchanged" | "changed" | "notInRegistry" | "failed";

export type EntityMoveResult = { entityId: string; status: EntityMoveStatus; from: string | null };
