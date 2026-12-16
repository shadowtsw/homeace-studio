import { describe, expect, it } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";

import { ROW_ACTION, useConditionalDraft, type ConditionalDraft } from "../useConditionalDraft";

const seed = (): ConditionalDraft => ({
  rows: [
    { conditions: [], value: 1 },
    { conditions: [], value: 2 },
    { conditions: [], value: 3 },
  ],
  otherwise: 0,
});

function setUp() {
  const rows = useConditionalDraft();
  rows.start(seed());
  return rows;
}

const valuesOf = (rows: ReturnType<typeof useConditionalDraft>) =>
  rows.draft.value?.rows.map((row) => row.value);

describe("useConditionalDraft", () => {
  it("starts from a copy, with a key per row", () => {
    const original = seed();
    const rows = useConditionalDraft();

    rows.start(original);
    rows.draft.value!.otherwise = 9;

    expect(original.otherwise).toBe(0);
    expect(new Set(rows.rowKeys.value).size).toBe(3);
  });

  it("moves a row up and down, its key with it", () => {
    const rows = setUp();
    const keyOfSecond = rows.rowKeys.value[1];

    rows.rowAction(1, ROW_ACTION.up);
    expect(valuesOf(rows)).toEqual([2, 1, 3]);
    expect(rows.rowKeys.value[0]).toBe(keyOfSecond);

    rows.rowAction(0, ROW_ACTION.up);
    expect(valuesOf(rows)).toEqual([2, 1, 3]);

    rows.rowAction(2, ROW_ACTION.down);
    expect(valuesOf(rows)).toEqual([2, 1, 3]);
  });

  it("copies a row below itself with a new key, and deletes one", () => {
    const rows = setUp();

    rows.rowAction(0, ROW_ACTION.duplicate);
    expect(valuesOf(rows)).toEqual([1, 1, 2, 3]);
    expect(new Set(rows.rowKeys.value).size).toBe(4);

    rows.rowAction(3, ROW_ACTION.remove);
    expect(valuesOf(rows)).toEqual([1, 1, 2]);
    expect(rows.rowKeys.value).toHaveLength(3);
  });

  it("adds an empty row of the field and closes with null", () => {
    const rows = setUp();

    rows.addRow(FIELD_KIND.boolean);
    expect(rows.draft.value?.rows[3]?.value).toBe(false);

    rows.start(null);
    expect(rows.draft.value).toBeNull();
  });
});
