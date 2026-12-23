import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { catchError, throwError, type Observable } from "rxjs";

import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { SAVE_PLACE_FIELDS_KEY, SAVE_PLACE_KEY } from "./save-place.decorator";

/**
 * Tells the error filter that Home Assistant dropped away while a save place was saving (routes
 * marked `@SavePlace()`): it then picks the text that says to save again, for everything else the
 * one that says to try again (0.17.3, Session 146 point 4).
 */
@Injectable()
export class SavePlaceInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.reflector.get<boolean | undefined>(SAVE_PLACE_KEY, context.getHandler())) {
      return next.handle();
    }

    const fields = this.reflector.get<readonly string[] | null | undefined>(
      SAVE_PLACE_FIELDS_KEY,
      context.getHandler(),
    );
    if (fields && !this.namesAny({ context, fields })) return next.handle();

    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof HaUnreachableError) error.isWhileSaving = true;
        return throwError(() => error);
      }),
    );
  }

  /** Whether the body of the request names one of the fields only a save place sends. */
  private namesAny({
    context,
    fields,
  }: {
    context: ExecutionContext;
    fields: readonly string[];
  }): boolean {
    const request = context.switchToHttp().getRequest<{ body?: unknown }>();
    const body = request.body;
    if (typeof body !== "object" || body === null) return false;

    return fields.some((field) => (body as Record<string, unknown>)[field] !== undefined);
  }
}
