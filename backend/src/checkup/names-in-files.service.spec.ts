import { Subject } from "rxjs";

import type { Entry } from "../entries/entry.model";
import type { NameInFileState } from "../entries/names/name-in-file";
import type { NameInFileService } from "../entries/names/name-in-file.service";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import type { HomeSnapshot } from "../snapshot/home-snapshot.service";
import { NamesInFilesService } from "./names-in-files.service";

const entryOf = (entityId: string, name: string, isDisabled = false): Entry =>
  ({ entityId, name, kind: "script", isInRegistry: true, isDisabled }) as Entry;

function snapshotOf({
  alias = "Flur aus",
  disabled = false,
}: { alias?: string; disabled?: boolean } = {}): HomeSnapshot {
  return {
    entries: [entryOf("script.eingang", "Eingang aus", disabled)],
    registry: [
      {
        entity_id: "script.eingang",
        name: "Eingang aus",
        original_name: alias,
        disabled_by: disabled ? "user" : null,
      } as HaEntityRegistryEntry,
    ],
    configs: disabled ? new Map() : new Map([["script.eingang", { alias }]]),
  } as unknown as HomeSnapshot;
}

function setUp(read: () => Promise<NameInFileState>) {
  const names = {
    read: jest.fn(read),
    written$: new Subject<string>(),
    checked$: new Subject<string>(),
  };
  const service = new NamesInFilesService(names as unknown as NameInFileService);
  service.onModuleInit();
  return { service, names };
}

const differs: NameInFileState = { status: "differs", alias: "Flur aus", reason: null };

describe('NamesInFilesService (the card "Name in der Datei weicht ab", question 4b)', () => {
  it("names the entry with the name its file still says", async () => {
    const { service, names } = setUp(() => Promise.resolve(differs));

    expect([...(await service.differing(snapshotOf()))]).toEqual([["script.eingang", "Flur aus"]]);
    // The file is compared with the name the user gave the entry in the registry
    expect(names.read).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: "script.eingang", ownName: "Eingang aus" }),
    );
  });

  it("leaves out what HomeAce may not write, and what reads the same", async () => {
    const kept = setUp(() =>
      Promise.resolve({ status: "kept", alias: "Flur aus", reason: "outside" }),
    );
    const same = setUp(() =>
      Promise.resolve({ status: "same", alias: "Eingang aus", reason: null }),
    );

    expect((await kept.service.differing(snapshotOf())).size).toBe(0);
    expect((await same.service.differing(snapshotOf())).size).toBe(0);
  });

  it("reads a file again only when HA says something new about the name, or HomeAce wrote it", async () => {
    const { service, names } = setUp(() => Promise.resolve(differs));

    await service.differing(snapshotOf());
    await service.differing(snapshotOf());
    expect(names.read).toHaveBeenCalledTimes(1);

    await service.differing(snapshotOf({ alias: "Flur zu" }));
    expect(names.read).toHaveBeenCalledTimes(2);

    names.written$.next("script.eingang");
    await service.differing(snapshotOf({ alias: "Flur zu" }));
    expect(names.read).toHaveBeenCalledTimes(3);
  });

  it("reads a file again after an Angleichen that did not write it (Session 151, note A)", async () => {
    // The alias was corrected by hand in the file, HA has not reloaded: HA says the same as before,
    // but the server found the file changed. The row must not stay with the old value.
    const { service, names } = setUp(() => Promise.resolve(differs));
    await service.differing(snapshotOf());
    names.read.mockResolvedValue({ status: "same", alias: "Eingang aus", reason: null });

    names.checked$.next("script.eingang");

    expect((await service.differing(snapshotOf())).size).toBe(0);
    expect(names.read).toHaveBeenCalledTimes(2);
  });

  it("reads a flow disabled in HA every time: only its file tells", async () => {
    const { service, names } = setUp(() => Promise.resolve(differs));

    await service.differing(snapshotOf({ disabled: true }));
    const found = await service.differing(snapshotOf({ disabled: true }));

    expect(names.read).toHaveBeenCalledTimes(2);
    expect(found.get("script.eingang")).toBe("Flur aus");
  });

  it("leaves out a file it cannot read now, and tries again next time", async () => {
    const { service, names } = setUp(() => Promise.reject(new Error("HA busy")));

    expect((await service.differing(snapshotOf())).size).toBe(0);
    await service.differing(snapshotOf());
    expect(names.read).toHaveBeenCalledTimes(2);
  });
});
