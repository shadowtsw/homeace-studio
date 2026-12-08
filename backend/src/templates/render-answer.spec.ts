import { plainError, renderAnswerOf } from "./render-answer";
import { MAX_ERROR_LENGTH, MAX_WATCHED } from "./templates.constants";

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
    ).toEqual({ result: 21.5, entities: ["sensor.x", "input_number.y"], watchesAll: false });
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
