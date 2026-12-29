import { describe, expect, it } from "vitest";

import { matchesHaPattern } from "../textPattern";

const BS = String.fromCharCode(92);
const matches = (pattern: string, text: string) => matchesHaPattern({ pattern, text });

describe("matchesHaPattern", () => {
  it("looks from the start only, as HA does", () => {
    expect(matches("[a-z]+", "abc1")).toBe(true);
    expect(matches("[a-z]+", "1abc")).toBe(false);
    expect(matches("[a-z]+$", "abc1")).toBe(false);
    expect(matches("a|b", "xb")).toBe(false);
  });

  it("takes letters and digits of every script for \\w and \\d, as Python does", () => {
    expect(matches(`${BS}w+$`, "Küche_1")).toBe(true);
    expect(matches(`[${BS}w ]+$`, "Büro 2")).toBe(true);
    expect(matches(`${BS}d+$`, "١٢")).toBe(true);
    expect(matches(`${BS}W`, "ü")).toBe(false);
  });

  it("reads a backslash before plain punctuation as the character", () => {
    expect(matches(`a${BS}-b`, "a-b")).toBe(true);
    expect(matches(`[a${BS}-c]+$`, "a-c")).toBe(true);
    expect(matches(`${BS}.`, "x")).toBe(false);
  });

  it.each([
    `${BS}bword`,
    `${BS}Aabc`,
    `abc${BS}Z`,
    `[${BS}W]`,
    "[]a]",
    "(?P<n>a)",
    "(?i)a",
    "a{,3}",
    "(",
  ])("does not guess about %s", (pattern) => {
    expect(matches(pattern, "a")).toBeNull();
  });
});
