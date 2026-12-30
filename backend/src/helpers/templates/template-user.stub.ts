import type { DemoEntity } from "../../demo/demo-home";

const NOTICE_ENTRY = "01DEMOTEMPLATEPVLIGHT00000";

/** The case of Fund 201 (0.18): a number helper only a template helper's formula reads … */
export const PV_LIMIT: DemoEntity = {
  entityId: "input_number.pv_light_limit",
  name: "PV light limit",
  state: "150",
  platform: "input_number",
};

/** … and that template helper. */
export const PV_NOTICE: DemoEntity = {
  entityId: "binary_sensor.pv_light_notice",
  name: "PV light notice",
  state: "off",
  platform: "template",
  uniqueId: NOTICE_ENTRY,
  configEntryId: NOTICE_ENTRY,
  templateOptions: {
    state:
      "{{ states('sensor.solar_power') | float(0) < states('input_number.pv_light_limit') | float }}",
  },
};
