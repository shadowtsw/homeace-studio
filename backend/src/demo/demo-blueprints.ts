/**
 * Blueprint files of the demo home (0.17), as HA keeps them below `blueprints/<domain>/`: one made
 * in HomeAce (`homeace/`) and one with personal bits to share, one imported from a link (with a
 * YAML field and a place for own steps, 0.17 point 6), one script blueprint, one large one in
 * sections (the "Alle" and "Geändert" buttons of the recipe card in a finished entry), one with a
 * field of each kind (0.18, `field_zoo.yaml`). Own words,
 * read by the same YAML reader as files from outside (`readHaYaml`).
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
    light_data:
      name: Light settings
      description: Extra data for turning the light on, e.g. brightness_pct.
      default: {}
      selector:
        object: {}
    also_do:
      name: Also do
      description: Own steps after the light is on.
      default: []
      selector:
        action: {}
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
    data: !input light_data
  - sequence: !input also_do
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

const ROOM_CLIMATE = `blueprint:
  name: Room climate
  description: Heats a room by the clock, saves while nobody is home and while a window is open.
  domain: automation
  author: demo
  input:
    thermostat:
      name: Thermostat
      selector:
        entity:
          filter:
            domain: climate
    comfort_section:
      name: Comfort
      input:
        comfort_temp:
          name: Comfort temperature
          default: 21
          selector:
            number:
              min: 5
              max: 30
              step: 0.5
              unit_of_measurement: °C
        morning_start:
          name: Morning from
          default: "06:30:00"
          selector:
            time: {}
        weekend_start:
          name: Weekend morning from
          default: "08:00:00"
          selector:
            time: {}
        evening_end:
          name: Evening from
          default: "22:00:00"
          selector:
            time: {}
    saving_section:
      name: Saving
      collapsed: true
      input:
        eco_temp:
          name: Evening temperature
          default: 18
          selector:
            number:
              min: 5
              max: 30
              step: 0.5
              unit_of_measurement: °C
        away_temp:
          name: Away temperature
          default: 16
          selector:
            number:
              min: 5
              max: 30
              step: 0.5
              unit_of_measurement: °C
        presence:
          name: Who counts as home
          default: []
          selector:
            entity:
              multiple: true
              filter:
                domain: person
    window_section:
      name: Windows
      collapsed: true
      input:
        windows:
          name: Windows
          default: []
          selector:
            entity:
              multiple: true
              filter:
                domain: binary_sensor
                device_class: window
        window_wait:
          name: Open for
          default: 60
          selector:
            number:
              min: 0
              max: 600
              unit_of_measurement: s
        window_temp:
          name: Temperature while open
          default: 7
          selector:
            number:
              min: 5
              max: 30
              unit_of_measurement: °C
        notify_open:
          name: Tell me about open windows
          default: false
          selector:
            boolean: {}
    extras_section:
      name: Extras
      collapsed: true
      input:
        frost_temp:
          name: Frost warning below
          default: 5
          selector:
            number:
              min: 0
              max: 15
              unit_of_measurement: °C
        warning_text:
          name: Frost warning
          default: The room is getting cold
          selector:
            text: {}
mode: restart
variables:
  notify_open: !input notify_open
triggers:
  - trigger: time
    at: !input morning_start
    id: morning
  - trigger: time
    at: !input weekend_start
    id: weekend
  - trigger: time
    at: !input evening_end
    id: evening
  - trigger: state
    entity_id: !input windows
    to: "on"
    for: !input window_wait
    id: window
  - trigger: state
    entity_id: !input presence
    to: not_home
    id: away
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: window
        sequence:
          - action: climate.set_temperature
            target:
              entity_id: !input thermostat
            data:
              temperature: !input window_temp
          - if:
              - condition: template
                value_template: "{{ notify_open }}"
            then:
              - action: notify.notify
                data:
                  message: A window is open
      - conditions:
          - condition: trigger
            id: away
        sequence:
          - action: climate.set_temperature
            target:
              entity_id: !input thermostat
            data:
              temperature: !input away_temp
      - conditions:
          - condition: trigger
            id: evening
        sequence:
          - action: climate.set_temperature
            target:
              entity_id: !input thermostat
            data:
              temperature: !input eco_temp
    default:
      - action: climate.set_temperature
        target:
          entity_id: !input thermostat
        data:
          temperature: !input comfort_temp
      - if:
          - condition: numeric_state
            entity_id: !input thermostat
            attribute: current_temperature
            below: !input frost_temp
        then:
          - action: notify.notify
            data:
              message: !input warning_text
`;

/**
 * An own blueprint with what belongs to one home (0.17, sharing): a phone, a sensor in a formula and
 * an address with a key. "Blueprint teilen" lists them before anything goes out; Evening light has
 * none.
 */
const DOOR_LEFT_OPEN = `blueprint:
  name: Door left open
  description: Tells the phone when a door stays open while it is cold outside.
  domain: automation
  input:
    door:
      name: Door
      selector:
        entity:
          filter:
            - domain: binary_sensor
              device_class: door
    wait:
      name: Open for
      default:
        minutes: 5
      selector:
        duration: {}
triggers:
  - trigger: state
    entity_id: !input door
    to: "on"
    for: !input wait
conditions:
  - condition: template
    value_template: "{{ states('sensor.outside_temperature') | float(20) < 10 }}"
actions:
  - action: notify.mobile_app_demo_phone
    data:
      message: The door is still open.
      data:
        url: "https://demo-home.duckdns.org/lovelace/doors?token=7c1e9a24f0b85d36e2a4c7f1b9d03e58"
`;

/**
 * An own blueprint with one fixed lamp, for the sharing clip of the tutorial page: "Blueprint teilen"
 * names the lamp as private (a fixed ID of a thing), the time is an ingredient.
 */
const MOVIE_NIGHT = `blueprint:
  name: Movie night
  description: Dims the living room floor lamp to a cosy level at a set time.
  domain: automation
  input:
    start:
      name: Start
      default: "20:00:00"
      selector:
        time: {}
triggers:
  - trigger: time
    at: !input start
actions:
  - action: light.turn_on
    target:
      entity_id: light.living_room_floor_lamp
    data:
      brightness_pct: 20
`;

/**
 * A remote with four buttons (0.17.0, Fund 18): the trigger is HA's "Ereignis empfangen" with a
 * trigger ID, each button is a Wenn / Dann in "Dann" that checks the `button` of the event. To try
 * using, exporting and fetching a blueprint again ("Gibt es schon"); no brand in the name.
 */
// Its trigger "event.received" came with HA 2026.4; older HA refuse it already on import (owner 15.12.: state
// the need instead of forcing the old trigger form; about 6 % of installations that can run the app are older).
const DIMMER_REMOTE = `blueprint:
  name: Dimmer remote
  description: Turns a light on, off, brighter or dimmer with the buttons of a remote.
  domain: automation
  homeassistant:
    min_version: 2026.4.0
  input:
    remote:
      name: Remote
      default: event.living_room_dimmer_action
      selector:
        entity:
          filter:
            - domain: event
    light:
      name: Light
      default: light.living_room
      selector:
        entity:
          filter:
            - domain: light
    step:
      name: Step size
      description: How much a press of up or down changes the brightness, in percent.
      default: 20
      selector:
        number:
          min: 5
          max: 50
          unit_of_measurement: "%"
variables:
  step: !input step
triggers:
  - trigger: event.received
    target:
      entity_id: !input remote
    options:
      event_type:
        - press
    id: press
actions:
  - if:
      - condition: trigger
        id: press
      - condition: state
        entity_id: !input remote
        attribute: button
        state: "on"
    then:
      - action: light.turn_on
        target:
          entity_id: !input light
  - if:
      - condition: trigger
        id: press
      - condition: state
        entity_id: !input remote
        attribute: button
        state: "off"
    then:
      - action: light.turn_off
        target:
          entity_id: !input light
  - if:
      - condition: trigger
        id: press
      - condition: state
        entity_id: !input remote
        attribute: button
        state: "up"
    then:
      - action: light.turn_on
        target:
          entity_id: !input light
        data:
          brightness_step_pct: !input step
  - if:
      - condition: trigger
        id: press
      - condition: state
        entity_id: !input remote
        attribute: button
        state: "down"
    then:
      - action: light.turn_on
        target:
          entity_id: !input light
        data:
          brightness_step_pct: "{{ 0 - step | int }}"
`;

/**
 * One of each kind of field the other blueprints of the demo do not have (0.18, Funde 176 to 179): one
 * choice, several with and without a default, a text over several lines, a formula, a password, a
 * date, an area, a device, a color, an icon and a free value.
 */
const FIELD_ZOO = `blueprint:
  name: Field zoo
  description: Has one of each kind of field, to try how they are filled in.
  domain: automation
  input:
    at:
      name: Time
      default: "07:30:00"
      selector:
        time: {}
    days:
      name: Weekdays
      description: Without a tick it runs every day.
      default:
        - mon
        - tue
        - wed
        - thu
        - fri
      selector:
        select:
          multiple: true
          options:
            - label: Monday
              value: mon
            - label: Tuesday
              value: tue
            - label: Wednesday
              value: wed
            - label: Thursday
              value: thu
            - label: Friday
              value: fri
            - label: Saturday
              value: sat
            - label: Sunday
              value: sun
    topics:
      name: Topics
      description: What the message talks about.
      selector:
        select:
          multiple: true
          options:
            - Weather
            - Calendar
            - Waste collection
    tone:
      name: Tone
      default: friendly
      selector:
        select:
          options:
            - label: Friendly
              value: friendly
            - label: Short
              value: short
    message:
      name: Message
      default: |-
        Good morning!
        Here is your day.
      selector:
        text:
          multiline: true
    extra_line:
      name: Extra line
      default: "{{ now().strftime('%H:%M') }}"
      selector:
        template: {}
    access_code:
      name: Access code
      default: ""
      selector:
        text:
          type: password
    from_day:
      name: From
      default: "2026-01-01"
      selector:
        date: {}
    room:
      name: Room
      default: living_room
      selector:
        area: {}
    speaker:
      name: Speaker
      default: ""
      selector:
        device:
          filter:
            - integration: sonos
    color:
      name: Light color
      default:
        - 255
        - 180
        - 100
      selector:
        color_rgb: {}
    symbol:
      name: Icon
      default: mdi:weather-sunny
      selector:
        icon: {}
    details:
      name: More details
      default:
        lines: 3
      selector:
        object: {}
variables:
  days: !input days
  topics: !input topics
  tone: !input tone
  message: !input message
  extra_line: !input extra_line
  access_code: !input access_code
  from_day: !input from_day
  speaker: !input speaker
  symbol: !input symbol
  details: !input details
triggers:
  - trigger: time
    at: !input at
conditions:
  - condition: template
    value_template: "{{ not days or now().strftime('%a') | lower in days }}"
  - condition: template
    value_template: "{{ now().date() | string >= from_day }}"
actions:
  - action: light.turn_on
    target:
      area_id: !input room
    data:
      rgb_color: !input color
  - action: notify.notify
    data:
      title: "{{ topics | join(', ') }}"
      message: "{{ message }}\\n{{ extra_line }}"
`;

export const DEMO_BLUEPRINTS: DemoBlueprint[] = [
  { domain: "automation", path: "homeace/evening_light.yaml", yaml: EVENING_LIGHT },
  { domain: "automation", path: "homeace/door_left_open.yaml", yaml: DOOR_LEFT_OPEN },
  { domain: "automation", path: "homeace/movie_night.yaml", yaml: MOVIE_NIGHT },
  { domain: "automation", path: "demo/light_on_motion.yaml", yaml: MOTION_LIGHT },
  { domain: "script", path: "demo/ask_and_act.yaml", yaml: NOTIFY_ANSWER },
  { domain: "automation", path: "demo/room_climate.yaml", yaml: ROOM_CLIMATE },
  { domain: "automation", path: "demo/dimmer_remote.yaml", yaml: DIMMER_REMOTE },
  { domain: "automation", path: "demo/field_zoo.yaml", yaml: FIELD_ZOO },
];
