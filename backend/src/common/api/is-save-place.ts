import type { ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";

import { SAVE_PLACE_FIELDS_KEY, SAVE_PLACE_KEY } from "./save-place.decorator";

/** Whether this request comes from a save place (`@SavePlace()`, with its `onlyWith`). */
export function isSavePlace({
  reflector,
  context,
}: {
  reflector: Reflector;
  context: ExecutionContext;
}): boolean {
  const handler = context.getHandler();
  if (!reflector.get<boolean | undefined>(SAVE_PLACE_KEY, handler)) return false;

  const fields = reflector.get<readonly string[] | null | undefined>(
    SAVE_PLACE_FIELDS_KEY,
    handler,
  );
  return !fields || namesAny({ context, fields });
}

/** Whether the body of the request names one of the fields only a save place sends. */
function namesAny({
  context,
  fields,
}: {
  context: ExecutionContext;
  fields: readonly string[];
}): boolean {
  const { body } = context.switchToHttp().getRequest<{ body?: unknown }>();
  if (typeof body !== "object" || body === null) return false;

  return fields.some((field) => (body as Record<string, unknown>)[field] !== undefined);
}
