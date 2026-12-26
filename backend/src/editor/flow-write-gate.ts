import { Injectable } from "@nestjs/common";

/** Runs `task`, a write of the config of the automation or script `entityId`, when it may. */
export type FlowWriteRunner = <T>(entityId: string, task: () => Promise<T>) => Promise<T>;

/**
 * Lets a write of a flow's config from outside the blueprint area wait for the lock of the own
 * blueprint the flow runs on (0.17.3, Fund 99): renaming writes `alias` into the config (Fund 104),
 * and saving the next version moves the flow onto the frozen copy with the config it read before;
 * a rename in between was lost while both said "gespeichert". The blueprint module sets the runner
 * (`OwnLocksService`), so the entries module needs no import of it (that would be a circle). Until
 * then, and in tests without it, the write runs at once.
 */
@Injectable()
export class FlowWriteGate {
  private runner: FlowWriteRunner = (_entityId, task) => task();

  use(runner: FlowWriteRunner): void {
    this.runner = runner;
  }

  run<T>(entityId: string, task: () => Promise<T>): Promise<T> {
    return this.runner(entityId, task);
  }
}
