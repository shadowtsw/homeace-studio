import type { HaState } from "../../ha/ha.types";
import { DeviceRecords, MAX_DEVICE_RECORDS, MOVE_MS } from "./device-records";

const lamp = (deviceId: string): HaState => ({ entity_id: deviceId, state: "off", attributes: {} });

/** `count` devices on trial, each a little later than the one before. */
function onTrial(count: number): DeviceRecords {
  const records = new DeviceRecords();
  for (let now = 0; now < count; now++) {
    const deviceId = `light.l${now}`;
    records.begin({ deviceId, trialId: "trial-one", state: lamp(deviceId), now });
    records.sent({ deviceId, trialId: "trial-one", value: { state: "on" }, now });
  }

  return records;
}

describe("DeviceRecords", () => {
  it("lets the device touched longest ago go above the limit, and says which", () => {
    const records = onTrial(MAX_DEVICE_RECORDS + 2);
    records.sent({
      deviceId: "light.l0",
      trialId: "trial-one",
      value: { state: "on" },
      now: 9_999,
    });

    expect(records.tidyUp(9_999)).toEqual(["light.l1", "light.l2"]);
    expect(records.size).toBe(MAX_DEVICE_RECORDS);
  });

  it("keeps a device that went back only as long as it may be on its way", () => {
    const records = onTrial(2);
    records.isBack({ deviceId: "light.l0", now: 10 });

    records.tidyUp(10 + MOVE_MS);
    expect(records.size).toBe(2);
    records.tidyUp(11 + MOVE_MS);

    expect(records.heldBy("trial-one")).toEqual(["light.l1"]);
    expect(records.size).toBe(1);
  });
});
