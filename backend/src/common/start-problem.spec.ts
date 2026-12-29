import { endStart, StartProblem } from "./start-problem";

describe("endStart", () => {
  it("says a problem the person can put right in one line and ends with 1", () => {
    const logError = jest.fn();
    const exit = jest.fn();

    endStart(new StartProblem("cannot save in /config"), { logError, exit });

    expect(logError.mock.calls).toEqual([["cannot save in /config"]]);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("passes every other error on, with its stack trace", () => {
    const logError = jest.fn();
    const exit = jest.fn();
    const fault = new TypeError("x is undefined");

    expect(() => endStart(fault, { logError, exit })).toThrow(fault);
    expect(logError).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });
});
