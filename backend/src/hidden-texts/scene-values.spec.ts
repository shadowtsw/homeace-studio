import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import type { SceneValue } from "../scenes/scene.model";
import { hidesRecordOf } from "./hidden-text";
import { openedSceneEntities, shownSceneValue } from "./scene-values";
import { openSeal, sealValue } from "./sealed-value";

const PIN = "input_text.pin";
const hides = hidesRecordOf([]);

describe("sealValue", () => {
  it("gives the same value the same seal, and another value or entity another one", () => {
    const seal = sealValue({ entityId: PIN, value: "1234" });

    expect(sealValue({ entityId: PIN, value: "1234" })).toBe(seal);
    expect(sealValue({ entityId: PIN, value: "1235" })).not.toBe(seal);
    expect(sealValue({ entityId: "input_text.other", value: "1234" })).not.toBe(seal);
  });

  it("does not tell how long the value is", () => {
    const short = sealValue({ entityId: PIN, value: "1" });
    expect(short).toHaveLength(sealValue({ entityId: PIN, value: "x".repeat(255) }).length);
  });

  it("opens every value as it was, with line breaks, quotes and signs beyond ASCII", () => {
    const breaks = String.fromCharCode(10, 13, 0);
    for (const value of ["", "1234", "ä€😀 '\"", breaks, "x".repeat(5000), 1234, true]) {
      expect(openSeal({ entityId: PIN, seal: sealValue({ entityId: PIN, value }) })).toEqual({
        value,
      });
    }
  });

  it("opens no seal of another entity, a changed one or a made-up text", () => {
    const seal = sealValue({ entityId: PIN, value: "1234" });
    const changed = (seal.startsWith("A") ? "B" : "A") + seal.slice(1);

    expect(openSeal({ entityId: "input_text.note", seal })).toBeNull();
    for (const wrong of [changed, seal.slice(0, -8), "", "1234", "x".repeat(2000)]) {
      expect(openSeal({ entityId: PIN, seal: wrong })).toBeNull();
    }
  });
});

describe("scene values", () => {
  const stored: SceneValue = { max: 20, state: "1234", mode: "password" };

  it("seals the state in its place and opens it to exactly what was stored", () => {
    const shown = shownSceneValue({ entityId: PIN, value: stored, hides });

    expect(Object.keys(shown)).toEqual(["max", HIDDEN_STATE_FIELD, "mode"]);
    expect(JSON.stringify(shown)).not.toContain("1234");
    expect(JSON.stringify(openedSceneEntities({ entities: { [PIN]: shown } }))).toBe(
      JSON.stringify({ [PIN]: stored }),
    );
  });

  it("leaves other devices and a helper without a value as they are", () => {
    const lamp = { state: "on", brightness: 3 };
    expect(shownSceneValue({ entityId: "light.desk", value: lamp, hides })).toBe(lamp);
    const gone = { state: "unavailable" };
    expect(shownSceneValue({ entityId: PIN, value: gone, hides })).toBe(gone);
  });

  it("refuses a seal it cannot open instead of writing it into the scene", () => {
    const entities = { [PIN]: { [HIDDEN_STATE_FIELD]: "from-before-a-restart" } };

    expect(() => openedSceneEntities({ entities })).toThrow();
    expect(openedSceneEntities({ entities, instead: () => stored })).toEqual({ [PIN]: stored });
  });
});
