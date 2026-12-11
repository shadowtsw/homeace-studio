import { firstValueFrom, take, toArray } from "rxjs";

import type {
  HaConnectionService,
  HaEventHandler,
  HaSubscribeOptions,
} from "../ha/ha-connection.service";
import { LIVE_DEBOUNCE_MS, LiveService } from "./live.service";

describe("LiveService", () => {
  it("subscribes to the live event types and fires once after a burst of relevant events", async () => {
    jest.useFakeTimers();
    const handlers = new Map<string, HaEventHandler>();
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => handlers.set(eventType, handler),
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();

    const emitted = firstValueFrom(service.changes$.pipe(take(1), toArray()));
    const registryHandler = handlers.get("category_registry_updated");
    const stateHandler = handlers.get("state_changed");

    registryHandler?.({ event_type: "category_registry_updated", data: {} });
    stateHandler?.({
      event_type: "state_changed",
      data: {
        entity_id: "automation.licht",
        old_state: { state: "on" },
        new_state: { state: "off" },
      },
    });
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    await expect(emitted).resolves.toHaveLength(1);
    expect([...handlers.keys()]).toContain("entity_registry_updated");
    jest.useRealTimers();
  });

  it("says once after a burst of skipped events that a change may be missing, reloads nothing", () => {
    jest.useFakeTimers();
    let dropped: () => void = () => undefined;
    const ha = {
      subscribe: () => undefined,
      onEventDropped: (handler: () => void) => {
        dropped = handler;
      },
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const skipped = jest.fn();
    const changed = jest.fn();
    const cleared = jest.fn();
    service.skipped$.subscribe(skipped);
    service.changes$.subscribe(changed);
    service.eachChange$.subscribe(cleared);

    dropped();
    dropped();
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(skipped).toHaveBeenCalledTimes(1);
    // No reload for the UI; caches read again, as after any change (it may have been one)
    expect(changed).not.toHaveBeenCalled();
    expect(cleared).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
