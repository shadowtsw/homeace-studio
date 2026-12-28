import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import type { Observable } from "rxjs";

import { HaCommandError } from "src/ha/ha-command.error";
import { HaConnectionService } from "src/ha/ha-connection.service";
import { HA_COMMAND, HA_ERROR_CODE } from "src/ha/ha.constants";
import type { HaEntityRegistryEntry } from "src/ha/ha.types";
import { changedInHa } from "./save-guard";

/** HA's own ID of the entry the page edited; frontend `services/registryIds.ts`. */
export const REGISTRY_ID_HEADER = "x-homeace-registry-id";

type SaveRequest = {
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string | undefined>;
};

/**
 * A save names the entry it is for twice: by its entity ID in the path and by HA's own ID in the
 * header. When they are two entries by now (the entity ID was handed on in HA, and the page was
 * asleep or offline), nothing is saved: 409 `FLOW_CHANGED_IN_HA`. The save guard's `base` alone
 * does not see it where both have the same settings (0.18, Fund 132).
 *
 * Without the header nothing changes: YAML without `id` has no such ID, and an open page of an
 * older version does not send it. The value is only compared, never used.
 */
@Injectable()
export class SameEntryInterceptor implements NestInterceptor {
  constructor(private readonly ha: HaConnectionService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const { headers, params } = context.switchToHttp().getRequest<SaveRequest>();
    const edited = headers[REGISTRY_ID_HEADER];
    const { entityId } = params;

    if (edited !== undefined && entityId !== undefined) {
      const now = await this.registryIdOf(entityId);
      if (now !== undefined && now !== edited) throw changedInHa(entityId);
    }
    return next.handle();
  }

  /** undefined when HA has nobody under it: the route itself says that the entry is gone. */
  private async registryIdOf(entityId: string): Promise<string | undefined> {
    try {
      const entry = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
      return entry.id;
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound)
        return undefined;
      throw error;
    }
  }
}
