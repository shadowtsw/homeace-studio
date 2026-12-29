import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

import type { AuthSession } from "./session-store";

/** Which login a request came with; only in HomeAce's own container. */
export type LoginRef = { sessionId: string; userId: string };

/** Beside the request and not in a header: nobody can claim a login. */
const logins = new WeakMap<Request, LoginRef>();

/** The session guard says whose request it let through. */
export function noteLogin({ request, session }: { request: Request; session: AuthSession }): void {
  logins.set(request, { sessionId: session.id, userId: session.userId });
}

export function loginOf(request: Request): LoginRef | undefined {
  return logins.get(request);
}

/** The login behind the request, or `undefined` inside HA, in the demo and without a login. */
export const LoginParam = createParamDecorator(
  (_data: unknown, context: ExecutionContext): LoginRef | undefined =>
    loginOf(context.switchToHttp().getRequest<Request>()),
);
