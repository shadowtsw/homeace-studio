import { Inject, Injectable, Logger } from "@nestjs/common";

import type { SceneRepository } from "../repositories/scene.repository";
import { checkedSceneEntities } from "../scene-entities";
import type { SceneValue } from "../scene.model";
import { SCENE_CLOCK, SCENE_REPOSITORY } from "../scenes.constants";
import { DeviceQueue } from "./device-queue";
import { DeviceRecords } from "./device-records";

/** Enough for every open tab; an older one only loses its protection against a late preview. */
const MAX_TRIALS = 200;

type TrialRef = {
  sceneId: string;
  /**
   * One trial of one page, named by the page. Missing from a page opened before the update: all
   * such trials of the scene then count as one.
   */
  trialId?: string;
};

export type PreviewOptions = TrialRef & { entities: Record<string, SceneValue> };

export type RestoreOptions = TrialRef & {
  /** Only these devices (trying one device); omitted or empty ends the whole trial. */
  deviceIds?: readonly string[];
};

type Trial = {
  id: string;
  /** Devices with a preview on its way, and which one is the newest: older ones are skipped. */
  claims: Map<string, number>;
  /** Ended as a whole: a preview that arrives after its own way back switches nothing. */
  hasEnded: boolean;
};

/**
 * "Vorschau" and "Ausprobieren" switch devices with `scene.apply` and put them back. How a device
 * was before is kept here per device ({@link DeviceRecords}), so nothing extra (like a snapshot
 * scene) shows up in HA. Per device everything runs one after the other ({@link DeviceQueue}).
 *
 * In doubt a device stays as it is: one that another trial switched since, one whose state before
 * is not known.
 */
@Injectable()
export class SceneTrialsService {
  private readonly logger = new Logger(SceneTrialsService.name);
  private readonly records = new DeviceRecords();
  private readonly queue = new DeviceQueue();
  private readonly trials = new Map<string, Trial>();
  private lastClaim = 0;

  constructor(
    @Inject(SCENE_REPOSITORY) private readonly scenes: SceneRepository,
    @Inject(SCENE_CLOCK) private readonly now: () => number,
  ) {}

  /**
   * Shows the given values on the devices now. The first time the trial touches a device, its state
   * is kept, so restore() can bring it back; later calls (live edits) only apply.
   *
   * @throws BadRequestException `SCENE_TOO_MANY_DEVICES` or `SCENE_VALUES_INVALID`
   *   (checkedSceneEntities); nothing is switched.
   */
  async preview(options: PreviewOptions): Promise<void> {
    const entities = checkedSceneEntities(options.entities);
    const trial = this.trialOf(options);
    if (trial.hasEnded) return;

    const deviceIds = Object.keys(entities);
    const claim = ++this.lastClaim;
    for (const id of deviceIds) trial.claims.set(id, claim);

    await this.queue.run({
      deviceIds,
      task: async () => {
        const isNewest = (id: string): boolean => trial.claims.get(id) === claim;
        await this.keepBefore({ trialId: trial.id, deviceIds: deviceIds.filter(isNewest) });
        // Asked again: a way back or a newer edit may have come while HA told the states
        const shown = deviceIds.filter(isNewest);
        await this.show({ trialId: trial.id, entities, deviceIds: shown });
      },
    });
  }

  /**
   * Brings devices back to how they were before the trial: the given ones, or all of it, which ends
   * it. A device another trial switched since is left to that one; when that one ends, the device
   * goes back to how it was before both.
   */
  async restore(options: RestoreOptions): Promise<void> {
    const trial = this.trialOf(options);
    const isWhole = !options.deviceIds?.length;
    const deviceIds = isWhole
      ? [...new Set([...trial.claims.keys(), ...this.records.heldBy(trial.id)])]
      : (options.deviceIds ?? []);

    // Previews still waiting in line lose their claim, so they switch nothing any more
    for (const id of deviceIds) trial.claims.delete(id);
    if (isWhole) trial.hasEnded = options.trialId !== undefined;

    try {
      await this.queue.run({ deviceIds, task: () => this.bringBack({ trial, deviceIds }) });
    } catch (error) {
      // Not back: the page still shows the trial and may go on with it
      trial.hasEnded = false;
      throw error;
    }
  }

  /** Keeps how the devices are that this trial has not touched yet. */
  private async keepBefore({
    trialId,
    deviceIds,
  }: {
    trialId: string;
    deviceIds: string[];
  }): Promise<void> {
    const beginning = deviceIds.filter((deviceId) => !this.records.isHeldBy({ deviceId, trialId }));
    if (beginning.length === 0) return;

    const states = await this.scenes.loadStates();
    const stateOf = new Map(states.map((state) => [state.entity_id, state]));
    const now = this.now();
    for (const deviceId of beginning) {
      this.records.begin({ deviceId, trialId, state: stateOf.get(deviceId), now });
    }
  }

  private async show({
    trialId,
    entities,
    deviceIds,
  }: {
    trialId: string;
    entities: Record<string, SceneValue>;
    deviceIds: string[];
  }): Promise<void> {
    if (deviceIds.length === 0) return;

    const now = this.now();
    for (const deviceId of deviceIds) {
      this.records.sent({ deviceId, trialId, value: entities[deviceId], now });
    }
    const dropped = this.records.tidyUp(now);
    if (dropped.length > 0) {
      this.logger.warn(
        `Too many devices on trial: ${dropped.length} will not go back by themselves`,
      );
    }

    await this.scenes.apply(Object.fromEntries(deviceIds.map((id) => [id, entities[id]])));
  }

  private async bringBack({
    trial,
    deviceIds,
  }: {
    trial: Trial;
    deviceIds: readonly string[];
  }): Promise<void> {
    const values = this.records.waysBack({ deviceIds, trialId: trial.id });
    if (Object.keys(values).length > 0) await this.scenes.apply(values);

    const now = this.now();
    for (const deviceId of deviceIds) {
      if (deviceId in values) this.records.isBack({ deviceId, now });
      else this.records.release({ deviceId, trialId: trial.id });
    }
    this.records.tidyUp(now);
  }

  private trialOf({ sceneId, trialId }: TrialRef): Trial {
    const id = trialId ?? `scene:${sceneId}`;
    const trial: Trial = this.trials.get(id) ?? { id, claims: new Map(), hasEnded: false };
    // Set anew: the map keeps the order of the last use, for the limit
    this.trials.delete(id);
    this.trials.set(id, trial);
    for (const oldest of this.trials.keys()) {
      if (this.trials.size <= MAX_TRIALS) break;
      this.trials.delete(oldest);
    }

    return trial;
  }
}
