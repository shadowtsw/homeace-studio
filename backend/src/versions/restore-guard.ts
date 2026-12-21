import { Injectable } from "@nestjs/common";

import type { VersionKind } from "./versions.model";

/** What is about to be written back to HA, with the kind of entry it is. */
export type RestoredConfig = { kind: VersionKind; config: Record<string, unknown> };

/** Throws the answer for a config that may not come back; resolves when it may. */
export type RestoreCheck = (restored: RestoredConfig) => Promise<void>;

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

  /** @throws whatever a registered check throws; nothing is written then. */
  async check(restored: RestoredConfig): Promise<void> {
    for (const check of this.checks) await check(restored);
  }
}
