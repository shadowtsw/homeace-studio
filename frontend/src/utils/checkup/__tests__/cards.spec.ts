import { describe, expect, it } from "vitest";

import { CHECKUP_CARDS, type CheckupCard } from "@/constants/checkup";

import { defaultCard, isNewIn } from "../cards";

const counts =
  (values: Partial<Record<CheckupCard, number>>) =>
  (card: CheckupCard): number =>
    values[card] ?? 0;

describe("defaultCard", () => {
  it("opens the first card with something to do", () => {
    expect(defaultCard({ cards: CHECKUP_CARDS, countOf: counts({ stale: 2, unused: 1 }) })).toBe(
      "unused",
    );
  });

  it("opens the trash only when nothing else has findings", () => {
    expect(defaultCard({ cards: CHECKUP_CARDS, countOf: counts({ trash: 3, failed: 1 }) })).toBe(
      "failed",
    );
    expect(defaultCard({ cards: CHECKUP_CARDS, countOf: counts({ trash: 3 }) })).toBe("trash");
  });

  it("falls back to the first card when all is fine", () => {
    expect(defaultCard({ cards: CHECKUP_CARDS, countOf: counts({}) })).toBe(CHECKUP_CARDS[0]);
    expect(defaultCard({ cards: [], countOf: counts({}) })).toBeNull();
  });
});

describe("isNewIn", () => {
  it("is news in every build of that minor version", () => {
    expect(isNewIn({ appVersion: "0.15.0", minor: "0.15" })).toBe(true);
    expect(isNewIn({ appVersion: "0.15.0-test5", minor: "0.15" })).toBe(true);
    expect(isNewIn({ appVersion: "0.15.2-preview.1", minor: "0.15" })).toBe(true);
  });

  it("is no news before or after", () => {
    expect(isNewIn({ appVersion: "0.16.0", minor: "0.15" })).toBe(false);
    expect(isNewIn({ appVersion: "0.1.5", minor: "0.15" })).toBe(false);
    expect(isNewIn({ appVersion: "0.150.0", minor: "0.15" })).toBe(false);
    expect(isNewIn({ appVersion: "dev", minor: undefined })).toBe(false);
  });
});
