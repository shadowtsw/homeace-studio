import { ConflictException } from "@nestjs/common";

import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { FlowRunsService } from "./flow-runs.service";
import { HaFlowRunRepository } from "./ha-flow-run.repository";

const LONG_RUN = [{ delay: { seconds: 60 } }];

/** "Ausführen" from the service down to the invented home, which answers like HA. */
describe("FlowRunsService in the demo", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup(config: Record<string, unknown>) {
    const fake = new FakeHa(createDemoHome());
    fake.restPost({
      path: "config/automation/config/run-probe",
      body: { alias: "Run probe", triggers: [], actions: LONG_RUN, ...config },
    });
    fake.restPost({
      path: "config/script/config/run_probe",
      body: { alias: "Run probe", sequence: LONG_RUN, ...config },
    });
    const repository = new HaFlowRunRepository(new DemoHaConnectionService(fake));
    repository.onModuleInit();
    const service = new FlowRunsService(repository);

    /** Presses "Ausführen"; answers "done", the error, or "waiting" when nothing came within a second. */
    return async (kind: string): Promise<unknown> => {
      let outcome: unknown = "waiting";
      void service.start({ entityId: `${kind}.run_probe`, name: "Run probe" }).then(
        () => (outcome = "done"),
        (error: unknown) => (outcome = error),
      );
      await jest.advanceTimersByTimeAsync(1_000);
      return outcome;
    };
  }

  it.each(["automation", "script"])(
    "%s: starts a long run and refuses the second",
    async (kind) => {
      const press = setup({ mode: "single" });

      expect(await press(kind)).toBe("done");
      expect(await press(kind)).toBeInstanceOf(ConflictException);
    },
  );

  it("says that an automation Home Assistant cannot load was not started", async () => {
    const repository = new HaFlowRunRepository(
      new DemoHaConnectionService(new FakeHa(createDemoHome())),
    );
    repository.onModuleInit();
    const entry = { entityId: "automation.dryer_done", name: "Dryer done" };

    await expect(new FlowRunsService(repository).start(entry)).rejects.toMatchObject({
      response: { message: "ENTRY_NOT_STARTED", params: { name: "Dryer done" } },
    });
  });

  it.each(["automation", "script"])("%s: waits in the queue up to the limit", async (kind) => {
    const press = setup({ mode: "queued", max: 2 });

    expect(await press(kind)).toBe("done");
    expect(await press(kind)).toBe("done");
    expect(await press(kind)).toBeInstanceOf(ConflictException);
  });

  it.each(["automation", "script"])("%s: starts over in mode restart", async (kind) => {
    const press = setup({ mode: "restart" });

    expect(await press(kind)).toBe("done");
    expect(await press(kind)).toBe("done");
  });
});
