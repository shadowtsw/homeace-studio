/**
 * Blueprint files of the demo home (0.17), as HA keeps them below `blueprints/<domain>/`: one made
 * in HomeAce (`homeace/`), one imported from a link, one script blueprint. Own words, read by the
 * same YAML reader as files from outside (`readHaYaml`).
 */
export type DemoBlueprint = { domain: "automation" | "script"; path: string; yaml: string };

const EVENING_LIGHT = `blueprint:
  name: Evening light
  description: Switches a light on at sunset and off at a fixed time.
  domain: automation
  input:
    light:
      name: Light
      selector:
        target:
          entity:
            domain: light
    off_time:
      name: Off at
      default: "23:00:00"
      selector:
        time: {}
triggers:
  - trigger: sun
    event: sunset
    id: sunset
  - trigger: time
    at: !input off_time
    id: off
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: sunset
        sequence:
          - action: light.turn_on
            target: !input light
    default:
      - action: light.turn_off
        target: !input light
`;

const MOTION_LIGHT = `blueprint:
  name: Light on motion
  description: Turns a light on while motion is seen, and off after a wait without motion.
  domain: automation
  author: demo
  source_url: https://example.com/blueprints/light_on_motion.yaml
  input:
    motion:
      name: Motion sensor
      selector:
        entity:
          filter:
            domain: binary_sensor
            device_class: motion
    light:
      name: Light
      selector:
        target:
          entity:
            domain: light
    wait:
      name: Wait without motion
      description: Seconds after the last motion.
      default: 120
      selector:
        number:
          min: 0
          max: 3600
          unit_of_measurement: s
mode: restart
max_exceeded: silent
triggers:
  - trigger: state
    entity_id: !input motion
    from: "off"
    to: "on"
actions:
  - action: light.turn_on
    target: !input light
  - wait_for_trigger:
      - trigger: state
        entity_id: !input motion
        from: "on"
        to: "off"
  - delay: !input wait
  - action: light.turn_off
    target: !input light
`;

const NOTIFY_ANSWER = `blueprint:
  name: Ask and act
  description: Sends a question to a phone and runs one of two actions for the answer.
  domain: script
  author: demo
  input:
    phone:
      name: Phone
      selector:
        device:
          filter:
            integration: mobile_app
    message:
      name: Question
      default: Shall I do it?
      selector:
        text: {}
    on_yes:
      name: When yes
      default: []
      selector:
        action: {}
mode: restart
sequence:
  - variables:
      answer_yes: "{{ 'YES_' ~ context.id }}"
  - domain: mobile_app
    type: notify
    device_id: !input phone
    message: !input message
    data:
      actions:
        - action: "{{ answer_yes }}"
          title: "Yes"
  - wait_for_trigger:
      - trigger: event
        event_type: mobile_app_notification_action
        event_data:
          action: "{{ answer_yes }}"
    timeout: "00:05:00"
    continue_on_timeout: false
  - sequence: !input on_yes
`;

export const DEMO_BLUEPRINTS: DemoBlueprint[] = [
  { domain: "automation", path: "homeace/evening_light.yaml", yaml: EVENING_LIGHT },
  { domain: "automation", path: "demo/light_on_motion.yaml", yaml: MOTION_LIGHT },
  { domain: "script", path: "demo/ask_and_act.yaml", yaml: NOTIFY_ANSWER },
];
