import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { CategoriesService, type EntityMove } from "../categories/categories.service";
import { apiError } from "../common/api/api-response";
import { SameEntriesService } from "../common/api/same-entries.service";
import { DependenciesService } from "../dependencies/dependencies.service";
import { MESSAGE_ID } from "../messages/message-ids";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { SORTING_SOURCES_REPOSITORY } from "./entity-sorting.constants";
import {
  ENTITY_MOVE_STATUS,
  EMPTY_SORTING_MEMORY,
  type EntityMoveResult,
  type EntitySortingMemory,
  type SortingContext,
  type SortingRunMove,
} from "./entity-sorting.model";
import type { SortingSourcesRepository } from "./repositories/sorting-sources.repository";
import { buildSortingContext } from "./sorting-context";
import { addToRun } from "./sorting-memory";

/** What the browser may change of the memory; the last run is written by the moves only. */
export type SortingMemoryChanges = Omit<EntitySortingMemory, "lastRun">;

export type SortingMove = { entityId: string; registryId?: string; categoryPath: string | null };

export type ApplyMovesOptions = {
  runId: string;
  moves: SortingMove[];
};

export type UndoOptions = {
  runId: string;
  entityIds: string[];
};

/** The tool "Entitäten einsortieren" (docs/features/entity-sorting.md). */
@Injectable()
export class EntitySortingService {
  constructor(
    private readonly snapshots: HomeSnapshotService,
    private readonly dependencies: DependenciesService,
    private readonly categories: CategoriesService,
    @Inject(SORTING_SOURCES_REPOSITORY) private readonly sources: SortingSourcesRepository,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly sameEntries: SameEntriesService,
  ) {}

  async context(): Promise<SortingContext> {
    const [snapshot, floors, labels, entityCategories, integrations, overlay] = await Promise.all([
      this.snapshots.get(),
      this.sources.floors(),
      this.sources.labels(),
      this.sources.entityCategories(),
      this.sources.integrationNames(),
      this.overlay.read(),
    ]);

    return buildSortingContext({
      entries: snapshot.entries,
      states: snapshot.states,
      registry: snapshot.registry,
      devices: snapshot.devices,
      areas: snapshot.areas,
      floors,
      labels,
      entityCategories,
      integrations,
      dependencies: this.dependencies.indexOf(snapshot),
      emptyFolders: overlay.folders,
      // Older overlays lack fields added later.
      memory: { ...EMPTY_SORTING_MEMORY, ...overlay.entitySorting },
    });
  }

  async saveMemory(changes: SortingMemoryChanges): Promise<void> {
    await this.overlay.update((overlay) => ({
      ...overlay,
      entitySorting: { ...changes, lastRun: overlay.entitySorting?.lastRun ?? null },
    }));
  }

  /**
   * One batch of a run. The first batch of a new `runId` replaces the last run, so undo always
   * covers the whole latest apply, however many batches it took.
   */
  async applyMoves({ runId, moves }: ApplyMovesOptions): Promise<EntityMoveResult[]> {
    const results = await this.moveSame(
      moves.map(({ categoryPath, ...ref }) => ({ ...ref, targetPath: categoryPath })),
    );
    const moveOf = new Map(moves.map((move) => [move.entityId, move]));
    const moved = results
      .filter((result) => result.status === ENTITY_MOVE_STATUS.moved)
      .map(({ entityId, from }): SortingRunMove => {
        const move = moveOf.get(entityId);
        const ownId = move?.registryId ? { registryId: move.registryId } : {};
        return { entityId, ...ownId, from, to: move?.categoryPath ?? null };
      });

    await this.overlay.update((overlay) => {
      const memory = overlay.entitySorting ?? EMPTY_SORTING_MEMORY;
      const at = new Date().toISOString();
      const lastRun = addToRun({ lastRun: memory.lastRun, runId, moves: moved, at });

      return { ...overlay, entitySorting: { ...memory, lastRun } };
    });

    return results;
  }

  /**
   * Moves entities of the last run back where they were. An entity whose folder changed since the
   * run is left alone. Done entities leave the run; once it is empty, there is nothing to undo.
   *
   * @throws NotFoundException `ENTITY_SORTING_RUN_NOT_FOUND` when `runId` is not the last run.
   */
  async undo({ runId, entityIds }: UndoOptions): Promise<EntityMoveResult[]> {
    const overlay = await this.overlay.read();
    const run = overlay.entitySorting?.lastRun;

    if (!run || run.runId !== runId) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.entitySortingRunNotFound }));
    }

    const wanted = new Set(entityIds);
    const moves = run.moves.filter((move) => wanted.has(move.entityId));
    const results = await this.moveSame(
      moves.map(({ from, to, ...ref }) => ({ ...ref, targetPath: from, expectedPath: to })),
    );
    const done = new Set(
      results
        .filter((result) => result.status !== ENTITY_MOVE_STATUS.failed)
        .map((result) => result.entityId),
    );

    await this.overlay.update((current) => {
      const memory = current.entitySorting ?? EMPTY_SORTING_MEMORY;
      if (memory.lastRun?.runId !== runId) return current;

      const left = memory.lastRun.moves.filter((move) => !done.has(move.entityId));
      const remainingRun = { ...memory.lastRun, moves: left };
      const lastRun = left.length > 0 ? remainingRun : null;

      return { ...current, entitySorting: { ...memory, lastRun } };
    });

    return results;
  }

  /**
   * Moves those that still are who the page or the run means. One whose entity ID is another one's
   * by now counts as gone: the suggestions and the run may be hours old (Fund 137).
   */
  private async moveSame(
    moves: (EntityMove & { registryId?: string })[],
  ): Promise<EntityMoveResult[]> {
    const entityIds = moves.map((move) => move.entityId);
    const { handedOn } = await this.sameEntries.split({
      entityIds,
      registryIds: moves.map((move) => move.registryId ?? ""),
    });
    const results = await this.categories.moveEntities(
      moves
        .filter((move) => !handedOn.has(move.entityId))
        .map(({ entityId, targetPath, expectedPath }) => ({ entityId, targetPath, expectedPath })),
    );
    const refused = (entityId: string): EntityMoveResult => ({
      entityId,
      status: ENTITY_MOVE_STATUS.notInRegistry,
      from: null,
    });

    return this.sameEntries.inOrder({ entityIds, results, handedOn, refused });
  }
}
