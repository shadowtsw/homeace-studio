import { limitResult, plainError, renderAnswerOf } from "./render-answer";
import { MAX_ERROR_LENGTH, MAX_RESULT_LENGTH, MAX_WATCHED } from "./templates.constants";

describe("renderAnswerOf", () => {
  it("takes HA's result and the entities it watches", () => {
    expect(
      renderAnswerOf({
        result: 21.5,
        listeners: {
          all: false,
          entities: ["sensor.x", "input_number.y"],
          domains: [],
          time: false,
        },
      }),
    ).toEqual({
      result: 21.5,
      isCut: false,
      entities: ["sensor.x", "input_number.y"],
      watchesAll: false,
    });
  });

  it("drops listeners that are no entity IDs and keeps at most a few", () => {
    const many = Array.from({ length: MAX_WATCHED + 5 }, (_, index) => `sensor.s${index}`);
    const answer = renderAnswerOf({
      result: true,
      listeners: { all: true, entities: ["<b>x</b>", 5, ...many] },
    });

    expect(answer).toMatchObject({ result: true, watchesAll: true });
    expect("entities" in answer && answer.entities).toHaveLength(MAX_WATCHED);
    expect("entities" in answer && answer.entities[0]).toBe("sensor.s0");
  });

  it("passes HA's error on, and a warning apart from it", () => {
    expect(renderAnswerOf({ error: "UndefinedError: 'x' is undefined", level: "ERROR" })).toEqual({
      error: "UndefinedError: 'x' is undefined",
    });
    expect(renderAnswerOf({ error: "careful", level: "WARNING" })).toMatchObject({
      warning: "careful",
    });
  });

  it("cuts a huge result to 2,000 characters and says so (R2-F1)", () => {
    const text = renderAnswerOf({ result: "x".repeat(50_000), listeners: {} });
    const list = renderAnswerOf({ result: Array.from({ length: 1_000 }, (_, index) => index) });

    expect(text).toMatchObject({ isCut: true });
    expect("result" in text && text.result).toHaveLength(MAX_RESULT_LENGTH);
    expect(list).toMatchObject({ isCut: true });
    expect("result" in list && list.result).toEqual(expect.stringMatching(/^\[0,1,2,/));
    expect("result" in list && String(list.result)).toHaveLength(MAX_RESULT_LENGTH);
  });

  it("answers an empty error for anything that is no event", () => {
    expect(renderAnswerOf("nonsense")).toEqual({ error: "" });
  });
});

describe("plainError", () => {
  it("drops control characters but keeps line breaks", () => {
    expect(plainError("a\u0000b\u001bc\nd")).toBe("abc\nd");
  });

  it("cuts a long text", () => {
    const text = plainError("x".repeat(MAX_ERROR_LENGTH * 2));
    expect(text).toHaveLength(MAX_ERROR_LENGTH);
    expect(text.endsWith("…")).toBe(true);
  });

  it("gives an empty text for what is no text", () => {
    expect(plainError({ message: "x" })).toBe("");
  });
});

describe("limitResult", () => {
  it("passes short results, numbers, true/false and null as they are", () => {
    expect(limitResult("22,5 °C")).toEqual({ result: "22,5 °C", isCut: false });
    expect(limitResult(["a", "b"])).toEqual({ result: ["a", "b"], isCut: false });
    expect(limitResult(21.5)).toEqual({ result: 21.5, isCut: false });
    expect(limitResult(false)).toEqual({ result: false, isCut: false });
    expect(limitResult(undefined)).toEqual({ result: null, isCut: false });
  });

  it("never cuts in the middle of a character pair", () => {
    const text = `${"x".repeat(MAX_RESULT_LENGTH - 1)}😀more`;
    const { result, isCut } = limitResult(text);

    expect(isCut).toBe(true);
    expect(result).toBe("x".repeat(MAX_RESULT_LENGTH - 1));
  });
});
