import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { catchError, throwError, type Observable } from "rxjs";

import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { SAVE_PLACE_KEY } from "./save-place.decorator";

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

    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof HaUnreachableError) error.isWhileSaving = true;
        return throwError(() => error);
      }),
    );
  }
}
