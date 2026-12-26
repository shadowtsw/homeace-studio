import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { lastValueFrom, of, throwError } from "rxjs";

import { HaTimeoutError } from "src/ha/ha-timeout.error";
import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { SavePlace } from "./save-place.decorator";
import { SavePlaceInterceptor } from "./save-place.interceptor";

class Routes {
  @SavePlace()
  save(this: void): void {}

  run(this: void): void {}
}

function contextOf(handler: () => void): ExecutionContext {
  return { getHandler: () => handler } as unknown as ExecutionContext;
}

function failing(error: unknown): CallHandler {
  return { handle: () => throwError(() => error) };
}

describe("SavePlaceInterceptor", () => {
  const interceptor = new SavePlaceInterceptor(new Reflector());
  const routes = new Routes();

  it("marks Home Assistant dropping away under a save place", async () => {
    const error = new HaUnreachableError("Home Assistant disconnected");

    const answer = lastValueFrom(interceptor.intercept(contextOf(routes.save), failing(error)));

    await expect(answer).rejects.toBe(error);
    expect(error.isWhileSaving).toBe(true);
  });

  it("leaves it unmarked under every other route", async () => {
    const error = new HaUnreachableError("Home Assistant disconnected");

    const answer = lastValueFrom(interceptor.intercept(contextOf(routes.run), failing(error)));

    await expect(answer).rejects.toBe(error);
    expect(error.isWhileSaving).toBe(false);
  });

  it("passes every other error and every answer through as it is", async () => {
    const timeout = new HaTimeoutError("the command");
    const failed = lastValueFrom(interceptor.intercept(contextOf(routes.save), failing(timeout)));
    await expect(failed).rejects.toBe(timeout);

    const answer = interceptor.intercept(contextOf(routes.save), { handle: () => of("done") });
    await expect(lastValueFrom(answer)).resolves.toBe("done");
  });
});

describe("SavePlaceInterceptor: a route shared by several places decides by the body", () => {
  class Shared {
    @SavePlace({ onlyWith: ["name", "icon"] })
    update(this: void): void {}
  }

  const interceptor = new SavePlaceInterceptor(new Reflector());
  const handler = new Shared().update;

  async function markedBy(body: unknown): Promise<boolean> {
    const error = new HaUnreachableError("Home Assistant disconnected");
    const context = {
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ body }) }),
    } as unknown as ExecutionContext;
    await expect(lastValueFrom(interceptor.intercept(context, failing(error)))).rejects.toBe(error);

    return error.isWhileSaving;
  }

  it("a name or an icon is the form or a name field: save", async () => {
    expect(await markedBy({ name: "Küche" })).toBe(true);
    expect(await markedBy({ icon: "mdi:lamp", areaId: "kitchen" })).toBe(true);
    expect(await markedBy({ name: null })).toBe(true);
  });

  it("only disabling, an area or labels is a click: try again", async () => {
    expect(await markedBy({ isDisabled: true })).toBe(false);
    expect(await markedBy({ areaId: "kitchen" })).toBe(false);
    expect(await markedBy({ labelIds: ["lights"] })).toBe(false);
    expect(await markedBy({})).toBe(false);
    expect(await markedBy(undefined)).toBe(false);
  });
});
