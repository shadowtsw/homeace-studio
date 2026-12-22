import { Injectable } from "@nestjs/common";

import type { VersionKind } from "./versions.model";

/** What is about to be written back to HA, with the kind of entry it is. */
export type RestoredConfig = { kind: VersionKind; config: Record<string, unknown> };

/**
 * Why a config would not run as it comes back: the answer "Version zurückholen" refuses with, and
 * `why`, what "Kürzlich gelöscht" says after bringing it back anyway (0.17.3, Fund 80).
 * `isRefusedByHa`: HA would not even save it (its schema refuses it, 400), so the trash keeps it.
 */
export type RestoreRefusal = { error: Error; why: Record<string, unknown>; isRefusedByHa: boolean };

/** Resolves with the refusal for a config that would not run; null when it may come back. */
export type RestoreCheck = (restored: RestoredConfig) => Promise<RestoreRefusal | null>;

/**
 * Checks a config before "Version zurückholen" and "Kürzlich gelöscht" write it back (0.17.3, Fund
 * 80). Versions know nothing of blueprints, and the blueprints module needs the editor, which needs
 * versions; so the blueprints module registers its rule here instead of versions asking it.
 */
@Injectable()
export class VersionRestoreGuard {
  private readonly checks: RestoreCheck[] = [];

  use(check: RestoreCheck): void {
    this.checks.push(check);
  }

  /** The first refusal of a registered check; null when the config would run. */
  async refusalOf(restored: RestoredConfig): Promise<RestoreRefusal | null> {
    for (const check of this.checks) {
      const refusal = await check(restored);
      if (refusal) return refusal;
    }
    return null;
  }

  /**
   * For "Kürzlich gelöscht": the refusal to say after bringing it back anyway (owner 21.12.2026).
   *
   * @throws the answer of one HA would refuse to save anyway; it stays in the trash then.
   */
  async forTrash(restored: RestoredConfig): Promise<RestoreRefusal | null> {
    const refusal = await this.refusalOf(restored);
    if (refusal?.isRefusedByHa) throw refusal.error;
    return refusal;
  }

  /** @throws the first refusal's answer; nothing is written then. */
  async check(restored: RestoredConfig): Promise<void> {
    const refusal = await this.refusalOf(restored);
    if (refusal) throw refusal.error;
  }
}
