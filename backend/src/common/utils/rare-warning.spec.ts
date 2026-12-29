import { RARE_WARNING_EVERY_MS, RareWarning } from "./rare-warning";

describe("RareWarning", () => {
  it("warns at once and then at most once an hour", () => {
    const warn = jest.fn();
    const warning = new RareWarning({ warn });

    warning.warn({ line: "Refused", now: 0 });
    warning.warn({ line: "Refused", now: RARE_WARNING_EVERY_MS - 1 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("Refused (logged at most once an hour)");

    warning.warn({ line: "Refused", now: RARE_WARNING_EVERY_MS });
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
