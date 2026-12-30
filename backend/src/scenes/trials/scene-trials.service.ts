import { Inject, Injectable, Logger } from "@nestjs/common";

import type { LoginRef } from "../../auth/request-login";
import { logError } from "../../common/utils/log-text";
import { readableSceneEntities, refuseOpenValues } from "../../hidden-texts/scene-values";
import type { SceneRepository } from "../repositories/scene.repository";
import { checkedSceneEntities } from "../scene-entities";
import type { ScenePreview, SceneValue } from "../scene.model";
import { SCENE_CLOCK, SCENE_REPOSITORY } from "../scenes.constants";
import { DeviceQueue } from "./device-queue";
import { DeviceRecords } from "./device-records";
import { TrialList, type EndLoginOptions, type Trial, type TrialRef } from "./trial-list";

/** Longer nobody waits for HA when logging out. */
export const END_LOGIN_MS = 3_000;

export type PreviewOptions = TrialRef & {
  entities: Record<string, SceneValue>;
  /** Whose trial it is; missing inside HA and in the demo, where nobody logs out. */
  login?: LoginRef;
};

export type RestoreOptions = TrialRef & {
  /** Only these devices (trying one device); omitted or empty ends the whole trial. */
  deviceIds?: readonly string[];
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
  private readonly trials = new TrialList();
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
   *   (checkedSceneEntities) or `SCENE_HIDDEN_VALUE_OPEN` (refuseOpenValues); nothing is switched.
   * @returns The devices that stay as they are (readableSceneEntities).
   */
  async preview(options: PreviewOptions): Promise<ScenePreview> {
    const sent = checkedSceneEntities(options.entities);
    const { entities, leftOut } = readableSceneEntities(sent);
    const { login } = options;
    const trial = this.trials.of(options);
    if (!this.trials.isOpen({ trial, login })) return { leftOut };
    trial.login = login;

    const deviceIds = Object.keys(entities);
    const claim = ++this.lastClaim;
    for (const id of deviceIds) trial.claims.set(id, claim);

    await this.queue.run({
      deviceIds,
      task: async () => {
        // In the queue, not before: waiting for HA here must not let a later edit go first
        await refuseOpenValues({ sent, loadStates: () => this.scenes.loadStates() });
        const isNewest = (id: string): boolean => trial.claims.get(id) === claim;
        await this.keepBefore({ trialId: trial.id, deviceIds: deviceIds.filter(isNewest) });
        // Asked again: a way back or a newer edit may have come while HA told the states
        const shown = deviceIds.filter(isNewest);
        await this.show({ trialId: trial.id, entities, deviceIds: shown });
      },
    });
    return { leftOut };
  }

  /**
   * Brings devices back to how they were before the trial: the given ones, or all of it, which ends
   * it. A device another trial switched since is left to that one; when that one ends, the device
   * goes back to how it was before both.
   */
  async restore(options: RestoreOptions): Promise<void> {
    const trial = this.trials.of(options);
    const { deviceIds = [], trialId } = options;
    if (deviceIds.length > 0) {
      await this.putBack({ trial, deviceIds });
      return;
    }

    trial.hasEnded = trialId !== undefined;
    try {
      await this.putBack({ trial });
    } catch (error) {
      // Not back: the page still shows the trial and may go on with it
      trial.hasEnded = false;
      throw error;
    }
  }

  /**
   * A login ended on purpose: its trials go back, in whichever tab they run ({@link TrialList.endOf}).
   * Never throws, never takes longer than {@link END_LOGIN_MS}. What is not back by then stays as it
   * is: nobody would expect the lamp to change some time later.
   *
   * @returns Whether everything went back.
   */
  async endLogin(options: EndLoginOptions): Promise<boolean> {
    const own = this.trials.endOf(options);
    if (own.length === 0) return true;

    let isTimeOver = false;
    const ways = own.map((trial) => this.putBackAtLogout({ trial, isTooLate: () => isTimeOver }));
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("no answer in time")), END_LOGIN_MS);
    });

    try {
      // Each one gets its chance, also after another one failed
      const outcomes = await Promise.race([Promise.allSettled(ways), limit]);
      for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
      return true;
    } catch (error) {
      this.logger.warn(`Logged out, a scene trial did not go back: ${logError(error)}`);
      return false;
    } finally {
      isTimeOver = true;
      clearTimeout(timer);
      for (const { id: trialId } of own) {
        this.records
          .heldBy(trialId)
          .forEach((id) => this.records.release({ deviceId: id, trialId }));
      }
    }
  }

  /**
   * The trial may be long over: a phone closes a tab without a word. A device sent to some time ago
   * and changed since is left as it is.
   */
  private async putBackAtLogout({
    trial,
    isTooLate,
  }: {
    trial: Trial;
    isTooLate: () => boolean;
  }): Promise<void> {
    const deviceIds = this.claimBack({ trial });

    await this.queue.run({
      deviceIds,
      task: async () => {
        if (isTooLate()) return;
        const old = this.records.sentLongAgo({ deviceIds, now: this.now() });
        const states = old.length > 0 ? await this.scenes.loadStates() : [];
        if (isTooLate()) return;
        const changed = new Set(this.records.changedSince({ deviceIds: old, states }));
        await this.bringBack({ trial, deviceIds: deviceIds.filter((id) => !changed.has(id)) });
      },
    });
  }

  private async putBack({
    trial,
    deviceIds,
  }: {
    trial: Trial;
    deviceIds?: readonly string[];
  }): Promise<void> {
    const claimed = this.claimBack({ trial, deviceIds });

    await this.queue.run({
      deviceIds: claimed,
      task: () => this.bringBack({ trial, deviceIds: claimed }),
    });
  }

  /**
   * Previews still waiting in line lose their claim, so they switch nothing any more.
   *
   * @returns The devices to put back; without any given, all the trial shows or is about to.
   */
  private claimBack({
    trial,
    deviceIds = [...new Set([...trial.claims.keys(), ...this.records.heldBy(trial.id)])],
  }: {
    trial: Trial;
    deviceIds?: readonly string[];
  }): readonly string[] {
    for (const id of deviceIds) trial.claims.delete(id);

    return deviceIds;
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

    await this.apply(Object.fromEntries(deviceIds.map((id) => [id, entities[id]])));
  }

  private async apply(values: Record<string, SceneValue>): Promise<void> {
    let contextId: string | null = null;
    try {
      contextId = await this.scenes.apply(values);
    } finally {
      this.records.answered({ deviceIds: Object.keys(values), contextId });
    }
  }

  private async bringBack({
    trial,
    deviceIds,
  }: {
    trial: Trial;
    deviceIds: readonly string[];
  }): Promise<void> {
    const values = this.records.waysBack({ deviceIds, trialId: trial.id });
    if (Object.keys(values).length > 0) await this.apply(values);

    const now = this.now();
    for (const deviceId of deviceIds) {
      if (deviceId in values) this.records.isBack({ deviceId, now });
      else this.records.release({ deviceId, trialId: trial.id });
    }
    this.records.tidyUp(now);
  }
}
