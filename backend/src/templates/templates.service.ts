import { Inject, Injectable } from "@nestjs/common";

import type { HaUser } from "../preferences/ha-user";
import { TEMPLATES_REPOSITORY } from "./templates.constants";
import type { RenderAnswer, TemplatesRepository } from "./templates.repository";

/** A newer request of the same person took this one's place before it reached HA. */
export type Superseded = { superseded: true };

export type RenderReply = RenderAnswer | Superseded;

type Waiting = {
  template: string;
  resolve: (reply: RenderReply) => void;
  reject: (error: unknown) => void;
};

type Slot = { isRunning: boolean; waiting: Waiting | null };

/** Opened locally or in the demo there is no HA user; all such requests share one slot. */
const NO_USER = "";

/**
 * "Ergebnis jetzt": renders a template the person is typing, read only. At most one render per
 * person runs in HA; while it runs, only the newest request waits and every older waiting one is
 * answered `superseded` without reaching HA. The browser waits for a pause in typing first.
 */
@Injectable()
export class TemplatesService {
  private readonly slots = new Map<string, Slot>();

  constructor(@Inject(TEMPLATES_REPOSITORY) private readonly repository: TemplatesRepository) {}

  render({ user, template }: { user: HaUser | null; template: string }): Promise<RenderReply> {
    const key = user?.id ?? NO_USER;
    const slot = this.slots.get(key) ?? { isRunning: false, waiting: null };
    this.slots.set(key, slot);

    if (!slot.isRunning) return this.run({ key, slot, template });

    slot.waiting?.resolve({ superseded: true });
    return new Promise((resolve, reject) => {
      slot.waiting = { template, resolve, reject };
    });
  }

  private async run({
    key,
    slot,
    template,
  }: {
    key: string;
    slot: Slot;
    template: string;
  }): Promise<RenderAnswer> {
    slot.isRunning = true;
    try {
      return await this.repository.render(template);
    } finally {
      slot.isRunning = false;
      this.next({ key, slot });
    }
  }

  /** Starts the one that waited, or forgets the person's slot. */
  private next({ key, slot }: { key: string; slot: Slot }): void {
    const waiting = slot.waiting;
    slot.waiting = null;
    if (!waiting) {
      this.slots.delete(key);
      return;
    }
    this.run({ key, slot, template: waiting.template }).then(waiting.resolve, waiting.reject);
  }
}
