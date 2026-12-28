import { describe, expect, it } from "vitest";

import { listChanges, type Listed } from "../listChanges";

type Row = [registryId: string | null, entityId: string];
const list = (...rows: Row[]): Listed[] =>
  rows.map(([registryId, entityId]) => ({
    entityId,
    name: registryId ?? "YAML",
    ...(registryId && { registryId }),
  }));

/** "from>to" for each renamed one, "-id" for each gone one. */
function changes(previous: Row[], next: Row[]): string[] {
  const { renamed, gone } = listChanges({ previous: list(...previous), next: list(...next) });
  return [
    ...renamed.map(({ from, to }) => `${from}>${to}`),
    ...gone.map(({ entityId }) => `-${entityId}`),
  ];
}

describe("listChanges: what a fresh list says of the one before (Fund 132)", () => {
  it.each<[string, Row[], Row[], string[]]>([
    ["nothing", [["1", "a"]], [["1", "a"]], []],
    ["a new one", [["1", "a"]], [["1", "a"], ["2", "b"]], []], // prettier-ignore
    ["renamed", [["1", "a"]], [["1", "b"]], ["a>b"]],
    ["gone", [["1", "a"]], [], ["-a"]],
    ["handed on", [["1", "a"], ["2", "c"]], [["1", "b"], ["2", "a"]], ["a>b", "c>a"]], // prettier-ignore
    ["swapped", [["1", "a"], ["2", "b"]], [["1", "b"], ["2", "a"]], ["a>b", "b>a"]], // prettier-ignore
    ["its ID is a new one's", [["1", "a"]], [["1", "b"], ["2", "a"]], ["a>b"]], // prettier-ignore
    ["deleted, its ID is a new one's", [["1", "a"]], [["2", "a"]], ["-a"]],
    ["deleted, its ID is the next one's", [["1", "a"], ["2", "b"]], [["2", "a"]], ["b>a", "-a"]], // prettier-ignore
    ["YAML: still there", [[null, "a"]], [[null, "a"]], []],
    ["YAML: a new ID is another one", [[null, "a"]], [[null, "b"]], ["-a"]],
    ["YAML that got an id", [[null, "a"]], [["1", "a"]], []],
    ["YAML that lost its id", [["1", "a"]], [[null, "a"]], []],
    ["YAML, its ID is a known one's", [[null, "a"], ["1", "b"]], [["1", "a"]], ["b>a", "-a"]], // prettier-ignore
  ])("%s", (_, previous, next, expected) => {
    expect(changes(previous, next)).toEqual(expected);
  });
});
