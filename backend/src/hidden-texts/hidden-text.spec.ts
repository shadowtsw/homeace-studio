import { hidesRecordOf, isHiddenNow, shownState } from "./hidden-text";

const PIN = "input_text.pin";
const NOTE = "input_text.note";
const password = { mode: "password" };
const openText = { mode: "text" };

describe("shownState", () => {
  it("hides the value of a password helper and marks it, never with a word in its place", () => {
    expect(shownState({ entityId: PIN, now: { state: "1234", attributes: password } })).toEqual({
      state: "",
      isStateHidden: true,
    });
  });

  it("hides an empty value too: that there is none says something as well", () => {
    const now = { state: "", attributes: password };
    expect(shownState({ entityId: PIN, now })).toEqual({ state: "", isStateHidden: true });
  });

  it("goes on with an open text and with everything that is no text helper", () => {
    expect(shownState({ entityId: NOTE, now: { state: "Hi", attributes: openText } })).toEqual({
      state: "Hi",
    });
    expect(shownState({ entityId: "light.desk", now: { state: "on", attributes: {} } })).toEqual({
      state: "on",
    });
  });

  it("goes on telling that a password helper is not available", () => {
    for (const state of ["unavailable", "unknown"]) {
      expect(shownState({ entityId: PIN, now: { state, attributes: {} } })).toEqual({ state });
    }
  });

  it("hides a text whose mode HA does not tell, or one HA may add", () => {
    expect(isHiddenNow({ entityId: PIN, now: { state: "1234" } })).toBe(true);
    expect(isHiddenNow({ entityId: PIN, now: { state: "1", attributes: { mode: "x" } } })).toBe(
      true,
    );
  });
});

describe("hidesRecordOf", () => {
  const hides = hidesRecordOf([
    { entity_id: PIN, state: "1234", attributes: password },
    { entity_id: NOTE, state: "Hi", attributes: openText },
  ]);

  it("goes by the mode now, and by the mode the value was kept with", () => {
    expect(hides({ entityId: PIN })).toBe(true);
    expect(hides({ entityId: NOTE })).toBe(false);
    expect(hides({ entityId: NOTE, recorded: openText })).toBe(false);
    // Changed to an open text since: the old value was kept as a password
    expect(hides({ entityId: NOTE, recorded: password })).toBe(true);
    // Changed to a password since: the old open value may be the same
    expect(hides({ entityId: PIN, recorded: openText })).toBe(true);
  });

  it("hides the value of a helper HA does not know right now, and nothing else", () => {
    expect(hides({ entityId: "input_text.gone", recorded: openText })).toBe(true);
    expect(hides({ entityId: "input_number.gone" })).toBe(false);
  });
});
