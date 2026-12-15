import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";

import { haUserFrom, type HaUser } from "./ha-user";

/**
 * The Home Assistant user behind the request (from the ingress headers), or `undefined` when the
 * request did not come through ingress (opened locally, demo). Use it in place of reading the headers
 * in a controller.
 */
export const HaUserParam = createParamDecorator(
  (_data: unknown, context: ExecutionContext): HaUser | undefined => {
    const { headers } = context.switchToHttp().getRequest<{ headers: IncomingHttpHeaders }>();
    return haUserFrom(headers) ?? undefined;
  },
);
