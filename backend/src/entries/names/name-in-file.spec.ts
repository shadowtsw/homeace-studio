import type { Entry } from "../entry.model";
import { nameCandidates, nameInFileState } from "./name-in-file";

const entryOf = (entityId: string, kind: Entry["kind"], extra: Partial<Entry> = {}): Entry =>
  ({ entityId, kind, name: "x", isInRegistry: true, isDisabled: false, ...extra }) as Entry;

const registered = (
  entity_id: string,
  name: string | null,
  extra: { original_name?: string | null; disabled_by?: string | null } = {},
) => ({ entity_id, name, original_name: null, disabled_by: null, ...extra });

describe("nameInFileState (one place decides whether the name in the file differs)", () => {
  it("differs only when HomeAce may write the file and it says another name", () => {
    expect(
      nameInFileState({ ownName: "Eingang aus", file: { isWritable: true, alias: "Flur aus" } }),
    ).toEqual({ status: "differs", alias: "Flur aus", reason: null });
    expect(
      nameInFileState({ ownName: "Flur aus", file: { isWritable: true, alias: "Flur aus" } }),
    ).toEqual({ status: "same", alias: "Flur aus", reason: null });
  });

  it("differs only where the entry has a name of its own in the registry (the card's condition)", () => {
    // Without one the entry shows the name HA loaded last: an alias changed by hand in the file is
    // the newer name, not an older one to overwrite (Session 151, note B)
    expect(
      nameInFileState({ ownName: null, file: { isWritable: true, alias: "Eingang aus" } }),
    ).toEqual({ status: "same", alias: "Eingang aus", reason: null });
    expect(
      nameInFileState({ ownName: "", file: { isWritable: true, alias: "Eingang aus" } }),
    ).toEqual({ status: "same", alias: "Eingang aus", reason: null });
  });

  it("keeps the reason where HomeAce may not write, and has nothing where no name is written", () => {
    expect(
      nameInFileState({
        ownName: "Eingang aus",
        file: { isWritable: false, alias: "Flur aus", reason: "outside" },
      }),
    ).toEqual({ status: "kept", alias: "Flur aus", reason: "outside" });
    expect(nameInFileState({ ownName: "X", file: null })).toEqual({
      status: "none",
      alias: null,
      reason: null,
    });
    expect(nameInFileState({ ownName: "X", file: { isWritable: true, alias: null } })).toEqual({
      status: "none",
      alias: null,
      reason: null,
    });
  });

  it("names what a scene or helper from YAML keeps: the name HA loaded from its file", () => {
    const file = { isWritable: false, alias: null, reason: "yaml" } as const;

    expect(nameInFileState({ ownName: "Abendlicht", loadedName: "Abend", file })).toEqual({
      status: "kept",
      alias: "Abend",
      reason: "yaml",
    });
    // HA loaded none (a YAML helper without `name`): no name is claimed
    expect(nameInFileState({ ownName: "Abendlicht", loadedName: null, file })).toEqual({
      status: "kept",
      alias: null,
      reason: "yaml",
    });
  });

  it("takes the loaded name only there: a file HomeAce read says its own name", () => {
    expect(
      nameInFileState({
        ownName: "Eingang aus",
        loadedName: "Geladen",
        file: { isWritable: false, alias: "Flur aus", reason: "outside" },
      }).alias,
    ).toBe("Flur aus");
    expect(
      nameInFileState({
        ownName: "Eingang aus",
        loadedName: "Geladen",
        file: { isWritable: true, alias: "Flur aus" },
      }),
    ).toEqual({ status: "differs", alias: "Flur aus", reason: null });
  });
});

describe("nameCandidates (which files are worth reading)", () => {
  it("takes a flow whose name in HA's registry is not the alias HA runs", () => {
    const entries = [
      entryOf("script.renamed", "script"),
      entryOf("script.same", "script"),
      entryOf("script.default", "script"),
    ];
    const registry = [
      registered("script.renamed", "Eingang aus"),
      registered("script.same", "Flur aus"),
      registered("script.default", null),
    ];
    const configs = new Map<string, unknown>([
      ["script.renamed", { alias: "Flur aus" }],
      ["script.same", { alias: "Flur aus" }],
      ["script.default", { alias: "Flur aus" }],
    ]);

    expect(nameCandidates({ entries, registry, configs }).map((e) => e.entityId)).toEqual([
      "script.renamed",
    ]);
  });

  it("always reads a flow disabled in HA (HA hands out no config of it), whatever on/off says", () => {
    const entries = [entryOf("automation.off", "automation", { isDisabled: true, state: null })];
    const registry = [registered("automation.off", "Eingang aus", { disabled_by: "user" })];

    expect(nameCandidates({ entries, registry, configs: new Map() })).toHaveLength(1);
  });

  it("takes a scene or helper whose name differs from the one HA loaded from its file", () => {
    const entries = [
      entryOf("scene.kino", "scene"),
      entryOf("input_boolean.gast", "helper"),
      entryOf("scene.hue", "scene", { isIntegrationScene: true }),
      entryOf("input_boolean.yaml", "helper", { isInRegistry: false }),
    ];
    const registry = [
      registered("scene.kino", "Kino", { original_name: "Abend" }),
      registered("input_boolean.gast", "Gast", { original_name: "Gast" }),
      registered("scene.hue", "Hue", { original_name: "Hue Szene" }),
    ];

    expect(
      nameCandidates({ entries, registry, configs: new Map() }).map((e) => e.entityId),
    ).toEqual(["scene.kino"]);
  });
});
