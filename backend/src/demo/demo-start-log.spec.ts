import { demoStartLog } from "./demo-start-log";

describe("demoStartLog", () => {
  it("names the heap limit in MB and that the Supervisor gave a token", () => {
    expect(demoStartLog({ heapLimitBytes: 300 * 1024 * 1024, hasSupervisorToken: true })).toBe(
      "Demo: heap limit 300 MB, Supervisor token set",
    );
  });

  it("says when there is no token, and never more than that", () => {
    expect(demoStartLog({ heapLimitBytes: 4_288 * 1024 * 1024, hasSupervisorToken: false })).toBe(
      "Demo: heap limit 4288 MB, Supervisor token not set",
    );
  });
});
