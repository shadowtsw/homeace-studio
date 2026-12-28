import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Observable } from "rxjs";

import { isPossibleEntityId } from "src/core/entityId";
import { HaCommandError } from "src/ha/ha-command.error";
import { HaConnectionService } from "src/ha/ha-connection.service";
import { HA_COMMAND, HA_ERROR_CODE } from "src/ha/ha.constants";
import type { HaEntityRegistryEntry } from "src/ha/ha.types";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { apiError } from "./api-response";
import { HANDED_ON_KEY, type HandedOnRule } from "./handed-on.decorator";
import { isSavePlace } from "./is-save-place";

/** HA's own ID of the entry the page means; frontend `services/registryIds.ts`. */
export const REGISTRY_ID_HEADER = "x-homeace-registry-id";

type SaveRequest = {
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string | undefined>;
  body?: unknown;
};

/**
 * A save, a deletion and every other action names the entry it is for twice: by its entity ID in the
 * path (or the body, `@HandedOn({ idIn })`) and by HA's own ID in the header. When they are two
 * entries by now (the entity ID was handed on in HA, and the page was asleep or offline), nothing is
 * done: 409 `ENTRY_HANDED_ON…`, whose text says what did not happen. The save guard's `base` alone
 * does not see it where both have the same settings (0.18, Fund 132).
 *
 * Without the header nothing changes: YAML without `id` has no such ID, and an open page of an
 * older version does not send it. The value is only compared, never used.
 */
@Injectable()
export class SameEntryInterceptor implements NestInterceptor {
  constructor(
    private readonly ha: HaConnectionService,
    private readonly reflector: Reflector,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<SaveRequest>();
    const meant = request.headers[REGISTRY_ID_HEADER];
    if (meant === undefined) return next.handle();

    const rule = this.reflector.get<HandedOnRule | undefined>(HANDED_ON_KEY, context.getHandler());
    const entityId = rule?.idIn ? idInBody(request, rule.idIn) : request.params.entityId;
    if (entityId === undefined) return next.handle();

    const now = await this.registryIdOf(entityId);
    if (now !== undefined && now !== meant) {
      const message = rule?.message ?? this.defaultMessage(context);
      throw new ConflictException(apiError({ message, details: { params: { entityId } } }));
    }
    return next.handle();
  }

  private defaultMessage(context: ExecutionContext): MessageId {
    return isSavePlace({ reflector: this.reflector, context })
      ? MESSAGE_ID.entryHandedOn
      : MESSAGE_ID.entryHandedOnChange;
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

/** Runs before the body is checked: anything that can be no entity ID is left to that check. */
function idInBody({ body }: SaveRequest, field: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[field];
  return isPossibleEntityId(value) ? value : undefined;
}
