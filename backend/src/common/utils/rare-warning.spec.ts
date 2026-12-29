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

  it("is not kept quiet by a clock set back", () => {
    const warn = jest.fn();
    const warning = new RareWarning({ warn });
    const twoWeeksMs = 14 * 24 * 60 * 60_000;

    warning.warn({ line: "Refused", now: twoWeeksMs });
    warning.warn({ line: "Refused", now: 0 });
    warning.warn({ line: "Refused", now: 1 });

    expect(warn).toHaveBeenCalledTimes(2);
  });
});
