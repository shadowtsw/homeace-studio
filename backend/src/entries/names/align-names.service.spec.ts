import { BadRequestException } from "@nestjs/common";
import { Subject } from "rxjs";

import { FlowWriteGate } from "../../editor/flow-write-gate";
import { HaUnreachableError } from "../../ha/ha-unreachable.error";
import type { Entry } from "../entry.model";
import type { EntryRepository } from "../repositories/entry.repository";
import { ALIGN_PART_MS, AlignNamesService } from "./align-names.service";
import type { NameInFileService } from "./name-in-file.service";

const entryOf = (entityId: string, name: string): Entry =>
  ({
    entityId,
    name,
    kind: entityId.startsWith("input_") ? "helper" : "automation",
    isInRegistry: true,
  }) as Entry;

function setUp(entries: Entry[], align: NameInFileService["align"]) {
  const names = { align: jest.fn(align), checked$: new Subject<string>() };
  const checked: string[] = [];
  names.checked$.subscribe((entityId) => checked.push(entityId));
  /** The names in HA's registry as of now; a test changes one to rename "in another window". */
  const ownNames = new Map(entries.map((entry) => [entry.entityId, entry.name]));
  const gate = new FlowWriteGate();
  const gated: string[] = [];
  gate.use((entityId, task) => {
    gated.push(entityId);
    return task();
  });
  const service = new AlignNamesService(
    {
      findAll: () => Promise.resolve(entries),
      findNames: (entityId: string) =>
        Promise.resolve({ ownName: ownNames.get(entityId) ?? null, loadedName: null }),
    } as unknown as EntryRepository,
    names as unknown as NameInFileService,
    gate,
  );
  return { service, names, gated, ownNames, checked };
}

const item = (entityId: string, name: string, alias = "Alt") => ({ entityId, name, alias });

describe('AlignNamesService (0.17.3, question 4b: "Alle angleichen")', () => {
  it("writes one entry after the other, never two files at once, flows under their lock", async () => {
    let running = 0;
    let most = 0;
    const { service, gated } = setUp(
      [entryOf("automation.a", "A"), entryOf("automation.b", "B"), entryOf("input_boolean.c", "C")],
      async () => {
        running++;
        most = Math.max(most, running);
        await Promise.resolve();
        running--;
        return "written";
      },
    );

    const results = await service.align([
      item("automation.a", "A"),
      item("automation.b", "B"),
      item("input_boolean.c", "C"),
    ]);

    expect(results.map((r) => r.result)).toEqual(["written", "written", "written"]);
    expect(most).toBe(1);
    expect(gated).toEqual(["automation.a", "automation.b"]);
  });

  it("writes nothing for an entry renamed or gone since the page read the card", async () => {
    const { service, names } = setUp([entryOf("automation.a", "Neu")], () =>
      Promise.resolve("written"),
    );

    const results = await service.align([item("automation.a", "Alt"), item("automation.x", "X")]);

    expect(results).toEqual([
      { entityId: "automation.a", result: "changed" },
      { entityId: "automation.x", result: "changed" },
    ]);
    expect(names.align).not.toHaveBeenCalled();
  });

  it("goes on after HA refused one entry, and stops when HA is gone", async () => {
    const { service } = setUp(
      ["a", "b", "c", "d"].map((key) => entryOf(`automation.${key}`, key)),
      ({ entry }) => {
        if (entry.entityId === "automation.a") throw new BadRequestException("refused");
        if (entry.entityId === "automation.b") throw new HaUnreachableError("gone");
        return Promise.resolve("written");
      },
    );

    const results = await service.align(
      ["a", "b", "c", "d"].map((key) => item(`automation.${key}`, key)),
    );

    expect(results.map((r) => r.result)).toEqual(["failed", "failed", "notTried", "notTried"]);
  });

  it("tells the check-up to read every file again that was not written (note A)", async () => {
    const outcomes: Record<string, "written" | "same" | "changed" | "kept"> = {
      "automation.a": "written",
      "automation.b": "same",
      "automation.c": "changed",
      "automation.d": "kept",
    };
    const { service, checked } = setUp(
      ["a", "b", "c", "d", "e"].map((key) => entryOf("automation." + key, key)),
      ({ entry }) => {
        if (entry.entityId === "automation.e") throw new HaUnreachableError("gone");
        return Promise.resolve(outcomes[entry.entityId] ?? "same");
      },
    );

    await service.align(
      ["a", "b", "c", "d", "e", "x"].map((key) => item("automation." + key, key)),
    );

    expect(checked).toEqual([
      "automation.b",
      "automation.c",
      "automation.d",
      "automation.e",
      "automation.x",
    ]);
  });

  it("aligns an entry once when the page sent it twice, and passes the name in the file on", async () => {
    const { service, names } = setUp([entryOf("automation.a", "A")], () => Promise.resolve("same"));

    const results = await service.align([
      item("automation.a", "A", "F"),
      item("automation.a", "A"),
    ]);

    expect(results).toEqual([{ entityId: "automation.a", result: "same" }]);
    expect(names.align).toHaveBeenCalledTimes(1);
    expect(names.align).toHaveBeenCalledWith({
      entry: { ...entryOf("automation.a", "A"), ownName: "A" },
      alias: "F",
    });
  });

  it("reads each name right before its write: renamed while an earlier row ran, nothing is written", async () => {
    const entries = [entryOf("automation.a", "A"), entryOf("automation.b", "B")];
    const written: string[] = [];
    const { service, ownNames } = setUp(entries, ({ entry }) => {
      written.push(entry.entityId);
      // Renamed in a second window while the first row is being written (Session 151, note C)
      ownNames.set("automation.b", "B neu");
      return Promise.resolve("written");
    });

    const results = await service.align([item("automation.a", "A"), item("automation.b", "B")]);

    expect(results.map((r) => r.result)).toEqual(["written", "changed"]);
    expect(written).toEqual(["automation.a"]);
  });

  it("writes nothing for an entry without a name of its own in the registry", async () => {
    const { service, names, ownNames } = setUp([entryOf("automation.a", "A")], () =>
      Promise.resolve("written"),
    );
    ownNames.delete("automation.a");

    const results = await service.align([item("automation.a", "A")]);

    expect(results).toEqual([{ entityId: "automation.a", result: "changed" }]);
    expect(names.align).not.toHaveBeenCalled();
  });
});

describe("AlignNamesService: a request stops starting rows when its time is up (Session 152, question 1)", () => {
  const ids = ["automation.a", "automation.b", "automation.c", "automation.d"];
  const entries = ids.map((entityId) => entryOf(entityId, entityId));
  const items = ids.map((entityId) => item(entityId, entityId));

  /** A clock the test moves: every written row takes `perRow` ms. No real time passes. */
  function slowHome(perRow: number) {
    let now = 1_000_000;
    const parts = setUp(entries, () => {
      now += perRow;
      return Promise.resolve("written");
    });
    return { ...parts, clock: () => now };
  }

  it("answers the rows it did not start as `later`, in order, and leaves their files alone", async () => {
    const { service, names, clock, checked } = slowHome(ALIGN_PART_MS / 2);

    const results = await service.align(items, clock);

    expect(results.map((row) => row.result)).toEqual(["written", "written", "later", "later"]);
    expect(names.align).toHaveBeenCalledTimes(2);
    // Nothing was tried for them: the check-up has nothing new to read
    expect(checked).toEqual([]);
  });

  it("always runs the first row, however slow the home is: every request gets further", async () => {
    const { service, clock } = slowHome(ALIGN_PART_MS * 3);

    const first = await service.align(items, clock);
    const second = await service.align(items.slice(1), clock);

    expect(first.map((row) => row.result)).toEqual(["written", "later", "later", "later"]);
    expect(second.map((row) => row.result)).toEqual(["written", "later", "later"]);
  });

  it("runs all rows while the time is not up", async () => {
    const { service, clock } = slowHome(ALIGN_PART_MS / 10);

    const results = await service.align(items, clock);

    expect(results.map((row) => row.result)).toEqual(["written", "written", "written", "written"]);
  });

  it("says `notTried`, not `later`, after Home Assistant was lost", async () => {
    let now = 0;
    const { service } = setUp(entries, () => {
      now += ALIGN_PART_MS * 2;
      return Promise.reject(new HaUnreachableError("gone"));
    });

    const results = await service.align(items, () => now);

    expect(results.map((row) => row.result)).toEqual([
      "failed",
      "notTried",
      "notTried",
      "notTried",
    ]);
  });
});
