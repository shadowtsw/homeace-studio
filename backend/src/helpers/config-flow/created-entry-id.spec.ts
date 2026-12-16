import { createdEntryId } from "./ha-config-flows";

describe("createdEntryId", () => {
  it("reads the ID of the entry a finished dialog made", () => {
    expect(createdEntryId({ type: "create_entry", result: { entry_id: "01JF" } })).toBe("01JF");
  });

  it("gives null when HA named none: no result, no ID, an ID that is no text", () => {
    expect(createdEntryId({ type: "create_entry" })).toBeNull();
    expect(createdEntryId({ result: {} })).toBeNull();
    expect(createdEntryId({ result: { entry_id: 7 } })).toBeNull();
  });

  it("gives null for a result that is no object", () => {
    expect(createdEntryId({ result: "01JF" })).toBeNull();
    expect(createdEntryId({ result: null })).toBeNull();
    expect(createdEntryId({ result: ["01JF"] })).toBeNull();
  });
});
