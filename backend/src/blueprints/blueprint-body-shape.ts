import type { IncomingMessage, ServerResponse } from "node:http";

import { exceededShapeOf } from "src/common/utils/json-shape";
import { BLUEPRINT_BODY_SHAPE } from "./blueprints.constants";

const HTTP_PAYLOAD_TOO_LARGE = 413;

/**
 * The JSON parser's `verify` hook for the blueprint routes (main.ts): refuses a body over
 * BLUEPRINT_BODY_SHAPE before it is parsed and before the ValidationPipe walks it. The parser hands
 * the error on with its status; the API answers `413 PAYLOAD_TOO_LARGE`, as for a body over the
 * byte limit (`clientErrorStatusOf` in api-exception.filter.ts).
 *
 * @throws Error with `status` 413 and `expose`, like the parser's own "too large".
 */
export function refuseBodyOverShape(
  _request: IncomingMessage,
  _response: ServerResponse,
  body: Buffer,
): void {
  const exceeded = exceededShapeOf({ bytes: body, limits: BLUEPRINT_BODY_SHAPE });
  if (exceeded === null) return;

  throw Object.assign(new Error(`Request body over the blueprint shape limit (${exceeded})`), {
    status: HTTP_PAYLOAD_TOO_LARGE,
    expose: true,
    type: "entity.too.large",
  });
}
