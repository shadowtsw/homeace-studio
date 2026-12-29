import type { SceneValue } from "../scene.model";
import { showsSent } from "./same-scene-value";

type Case = { name: string; entityId?: string; sent: SceneValue; current: SceneValue };

const check = ({ entityId = "light.lamp", sent, current }: Case): boolean =>
  showsSent({ entityId, sent, current });

const WHITES = { supported_color_modes: ["color_temp", "hs"] };

describe("showsSent", () => {
  const same: Case[] = [
    {
      name: "20 % that became 21 %",
      sent: { state: "on", brightness: 51 },
      current: { state: "on", brightness: 54 },
    },
    {
      name: "what the lamp reports beside what was sent",
      sent: { state: "on" },
      current: { state: "on", brightness: 200, friendly_name: "Lamp" },
    },
    {
      name: "an on/off lamp without brightness",
      sent: { state: "on", brightness: 51 },
      current: { state: "on" },
    },
    {
      name: "off, whatever else was sent",
      sent: { state: "off", brightness: 51 },
      current: { state: "off", brightness: 200 },
    },
    { name: "a bare on from scenes.yaml", sent: { state: true }, current: { state: "on" } },
    {
      name: "a colour a little beside, over the end of the circle",
      sent: { state: "on", hs_color: [358, 90] },
      current: { state: "on", color_mode: "hs", hs_color: [3, 94] },
    },
    {
      name: "nearly white, where the hue means nothing",
      sent: { state: "on", hs_color: [30, 2] },
      current: { state: "on", hs_color: [200, 4] },
    },
    {
      name: "a white tone counted in mireds",
      sent: { state: "on", color_temp_kelvin: 6500 },
      current: { state: "on", color_mode: "color_temp", color_temp_kelvin: 6535 },
    },
    {
      name: "a white tone beyond the end of the lamp's range",
      sent: { state: "on", color_temp_kelvin: 2000 },
      current: { state: "on", color_temp_kelvin: 2700, min_color_temp_kelvin: 2700 },
    },
    {
      name: "the colour that color_mode names, not the others",
      sent: { state: "on", color_mode: "color_temp", color_temp_kelvin: 2700, hs_color: [28, 65] },
      current: {
        state: "on",
        color_mode: "color_temp",
        color_temp_kelvin: 2710,
        hs_color: [80, 10],
      },
    },
    {
      name: "a white tone on a lamp that has only colours",
      sent: { state: "on", color_temp_kelvin: 2700 },
      current: { state: "on", color_mode: "hs", supported_color_modes: ["hs"] },
    },
    {
      name: "a cover that stopped a little early",
      entityId: "cover.blind",
      sent: { state: "open", current_position: 50 },
      current: { state: "open", current_position: 47 },
    },
    {
      name: "a fan with three speeds",
      entityId: "fan.hall",
      sent: { state: "on", percentage: 50 },
      current: { state: "on", percentage: 66, percentage_step: 33.33 },
    },
    {
      name: "a thermostat with whole degrees",
      entityId: "climate.hall",
      sent: { state: "heat", temperature: 20.5 },
      current: { state: "heat", temperature: 21, target_temp_step: 1, current_temperature: 17 },
    },
    {
      name: "a player that started to play",
      entityId: "media_player.radio",
      sent: { state: "on", volume_level: 0.3 },
      current: { state: "playing", volume_level: 0.31 },
    },
    {
      name: "a number written another way",
      entityId: "input_number.level",
      sent: { state: "20" },
      current: { state: "20.0" },
    },
  ];

  it.each(same.map((entry) => [entry.name, entry] as const))("same: %s", (_name, entry) => {
    expect(check(entry)).toBe(true);
  });

  const different: Case[] = [
    { name: "switched off", sent: { state: "on" }, current: { state: "off" } },
    {
      name: "clearly brighter",
      sent: { state: "on", brightness: 51 },
      current: { state: "on", brightness: 128 },
    },
    {
      name: "another colour",
      sent: { state: "on", hs_color: [0, 90] },
      current: { state: "on", hs_color: [120, 90] },
    },
    {
      name: "a colour although the lamp could show the white tone",
      sent: { state: "on", color_temp_kelvin: 2700 },
      current: { ...WHITES, state: "on", color_mode: "hs", color_temp_kelvin: null },
    },
    {
      name: "another white tone",
      sent: { state: "on", color_temp_kelvin: 2700 },
      current: { state: "on", color_temp_kelvin: 4000 },
    },
    {
      name: "half a degree on a thermostat that knows them",
      entityId: "climate.hall",
      sent: { state: "heat", temperature: 21 },
      current: { state: "heat", temperature: 21.5, target_temp_step: 0.5 },
    },
    {
      name: "a player switched off",
      entityId: "media_player.radio",
      sent: { state: "playing" },
      current: { state: "off" },
    },
    {
      name: "another source",
      entityId: "media_player.radio",
      sent: { state: "on", source: "Radio" },
      current: { state: "on", source: "TV" },
    },
    {
      name: "another number",
      entityId: "input_number.level",
      sent: { state: 20 },
      current: { state: "21", step: 1 },
    },
  ];

  it.each(different.map((entry) => [entry.name, entry] as const))(
    "different: %s",
    (_name, entry) => {
      expect(check(entry)).toBe(false);
    },
  );
});
