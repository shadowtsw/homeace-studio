// Copied from core/blueprints/import/__tests__/htmlTags.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { MAX_TAG_PASSES, hasHtmlTag, stripTags } from "../htmlTags";
import { plainText } from "../tree";

// Built at run time: no escapes in this file
const ZERO_WIDTH = String.fromCodePoint(0x200b);
const SOFT_HYPHEN = String.fromCodePoint(0xad);
const WORD_JOINER = String.fromCodePoint(0x2060);
const LINE = String.fromCodePoint(10);
const FULL_LT = String.fromCodePoint(0xff1c);
const FULL_GT = String.fromCodePoint(0xff1e);
const SMALL_LT = String.fromCodePoint(0xfe64);

/** Review 16.12., finding 13 v2: only real tags go, compared texts stay (owner). */
const STAYS: string[] = [
  "Lux < 30 und Bewegung > 0",
  "a<b",
  "x<y",
  "x <= 5",
  "Temperatur<=20 °C",
  "a -> b",
  "<-- Pfeil",
  "<=> gleich",
  "I <3 HA",
  "1<2>3",
  "5 > 3 < 4",
  "a < b > c",
  "Preis < 5 € > 2 €",
  "<<>>",
  "<>",
  "<ä>",
  "<https://example.com/a?b=1>",
  "<http://x.y>",
  "<mailto:a@b.de>",
  "< script>alert(1)</ script>",
  "{{ x < 3 }}",
  "{% if a<b %}ja{% endif %}",
  "&lt; 5",
  "AT&T und &amp;",
  `${FULL_LT}3`,
  // Finding 13 v3: without its ">" only a dangerous name or an attribute with "=" is a finding
  "a<b c",
  "Lux<Schwelle und Bewegung",
  "x<y oder z",
  "</b ohne Ende",
  "Wert<b = c",
  `Zeile 1 <i oben${LINE}Zeile 2`,
  // Counter-review G3: a ">" on a later line makes a tag only with an "=" or a dangerous name
  `Lux<Schwelle und Bewegung${LINE}Wert > 5`,
  `a<b${LINE}c>d`,
];

/** Counter-review G3: Jinja is no text only in a formula, and only with its end. */
const STAYS_IN_FORMULA: string[] = [
  "{{ x < 3 }}",
  "{{ a<b and c>d }}",
  "{% if a<b %}ja{% endif %}",
  "{{ states('sensor.lux') | int < 30 }}",
];

const REMOVED: [string, string][] = [
  ["<b>Wichtig</b>", "Wichtig"],
  ["Lux < 30 <b>und</b> Bewegung > 0", "Lux < 30 und Bewegung > 0"],
  ["Hallo<script>alert(1)</script>!", "Hallo!"],
  ["<SCRIPT>x</SCRIPT>y", "y"],
  ["<ScRiPt>x</sCrIpT>y", "y"],
  ["&lt;script&gt;x&lt;/script&gt;y", "y"],
  ["&#60;b&#62;fett", "fett"],
  ["&#x3c;i&#x3E;kursiv", "kursiv"],
  ["&#0060;u&#062;unten", "unten"],
  ["&LTb&GTfett", "fett"],
  ["&lt;b>gemischt", "gemischt"],
  [`${FULL_LT}script${FULL_GT}x${FULL_LT}/script${FULL_GT}y`, "y"],
  [`${SMALL_LT}b>klein`, "klein"],
  [`<${ZERO_WIDTH}script>x</script>y`, "y"],
  [`<scr${ZERO_WIDTH}ipt>x</script>y`, "y"],
  [`<${SOFT_HYPHEN}b>weich`, "weich"],
  [`<${WORD_JOINER}i>fest`, "fest"],
  // A browser reads "scr<b" as the name: only those two tags, no script is left
  ["<scr<b>ipt>alert(1)</scr<b>ipt>z", "ipt>alert(1)ipt>z"],
  ["<<b>script>alert(1)<</b>/script>z", "z"],
  ["<img src=x onerror=alert(1)>Bild", "Bild"],
  ["<svg/onload=alert(1)>x", "x"],
  ["<a href='https://x.y'>Link</a>", "Link"],
  ["<br/>Zeile", "Zeile"],
  ["<br />Zeile", "Zeile"],
  ["</b>Ende", "Ende"],
  ["<my-widget>x</my-widget>", "x"],
  ["<h1>Titel</h1>", "Titel"],
  ["<style>p { color: red }</style>Rest", "Rest"],
  ["<iframe src=x></iframe>Rest", "Rest"],
  ["<object data=x></object>Rest", "Rest"],
  ["<embed src=x>Rest", "Rest"],
  ["<template><b>x</b></template>Rest", "Rest"],
  ["<!-- Kommentar -->sichtbar", "sichtbar"],
  ["<!DOCTYPE html>Start", "Start"],
  ["<?xml version='1.0'?>Start", "Start"],
  ["Text <script src=x", "Text "],
  ["<script>nie geschlossen", ""],
  ["<img src=x onerror=alert(1)", ""],
  ["Bild <img oben", "Bild "],
  ["<svg onload=alert(1)", ""],
  ["<svg/onload=alert(1)", ""],
  ["Text <a href='https://x.y' und mehr", "Text "],
  ["<div onclick=alert(1) und mehr", ""],
  ["<b class = 'x'", ""],
  [`Zeile 1 <div x data-a="1"${LINE}Zeile 2`, `Zeile 1 ${LINE}Zeile 2`],
  ["</script und mehr", ""],
  [`<!-- offen${LINE}weiter`, `${LINE}weiter`],
  ["{{ 1 }}<b>x</b>", "{{ 1 }}x"],
  ["{{ '<script>' }}", "{{ '"],
  // Counter-review G3 (a): the name read as a browser reads it
  ["<x_y onclick=alert(1)>x", "x"],
  ["<a=1 onmouseover=alert(1)>x", "x"],
  ["<a.b autofocus onfocus=alert(1)>x", "x"],
  ["<my_tag>x</my_tag>", "x"],
  ["wenn a<b, dann c>d", "wenn ad"],
  ["<javascript:alert(1)>x", "x"],
  ["<https://x.y/autofocus/onfocus=alert(1)>x", "x"],
  ["<http://x.y/a style=color:red>x", "x"],
  // (b) its ">" on a later line
  [`<div${LINE}onmouseover=alert(1)>x`, "x"],
  [`Lux<Schwelle${LINE}a=b>`, "Lux"],
  [`<svg${LINE}>x`, "x"],
  [`<img${LINE}${LINE}src=x onerror=alert(1)>y`, "y"],
  // (c) no Jinja in names and descriptions
  ["Name {{ <img src=x onerror=alert(1)>", "Name {{ "],
  ["{{ a<b and c>d }}", "{{ ad }}"],
];

describe("stripTags: what stays", () => {
  it.each(STAYS)("keeps %j as it is", (text) => {
    const result = stripTags(text);

    expect(result.text).toBe(text);
    expect(result.removed).toBe(0);
    expect(hasHtmlTag(text)).toBe(false);
  });
});

describe("stripTags in a formula (counter-review G3)", () => {
  it.each(STAYS_IN_FORMULA)("keeps %j as it is", (text) => {
    expect(stripTags(text, { isTemplate: true })).toMatchObject({ text, removed: 0 });
  });

  it.each([
    ["{{ x }}<img src=x onerror=alert(1)>", "{{ x }}"],
    ["{{ '<script>alert(1)</script>' }}", "{{ '' }}"],
    // Without its end "{{" hides nothing
    ["{{ <img src=x onerror=alert(1)>", "{{ "],
  ])("takes %j as %j", (text, expected) => {
    expect(stripTags(text, { isTemplate: true }).text).toBe(expected);
  });
});

describe("stripTags: real tags go", () => {
  it.each(REMOVED)("takes %j as %j", (text, expected) => {
    expect(stripTags(text).text).toBe(expected);
    expect(hasHtmlTag(text)).toBe(true);
  });

  it("has at least 40 cases", () => {
    expect(STAYS.length + REMOVED.length).toBeGreaterThanOrEqual(40);
  });

  it("cuts only the tag out of the original: the rest stays as written", () => {
    const text = `Ä  ${FULL_LT}3  &amp; <b>y</b> &lt; 5`;

    expect(stripTags(text).text).toBe(`Ä  ${FULL_LT}3  &amp; y &lt; 5`);
  });
});

describe("stripTags: limits", () => {
  it("looks at 100 000 '<' once each, in one pass", () => {
    const text = "<".repeat(100_000);
    const result = stripTags(text);

    expect(result.text).toBe(text);
    expect(result.passes).toBe(1);
    expect(result.steps).toBeLessThanOrEqual(100_000 + 10);
  });

  it.each([
    ["<b ", 30_000],
    ["<!--", 25_000],
    ["<script>", 12_000],
    ["<!x", 30_000],
    [`<b${LINE}`, 30_000],
    ["</b <i ", 15_000],
    ["<b a ", 20_000],
    ["<b a= ", 15_000],
    ["<b =", 30_000],
    ["<a:", 30_000],
    ["<x_y ", 20_000],
    ["<https:/", 12_000],
    [`<a${LINE}b=`, 15_000],
    [`<b${LINE}c>`, 15_000],
    ["{{ <b", 15_000],
  ])("stays linear for %j repeated %i times", (piece, times) => {
    const text = piece.repeat(times);
    const result = stripTags(text);

    expect(result.passes).toBeLessThanOrEqual(2);
    expect(result.steps).toBeLessThanOrEqual(2 * text.length + 10);
  });

  it("stops after a fixed number of passes and then drops every < and >", () => {
    let text = "<b>";
    for (let level = 0; level < MAX_TAG_PASSES + 3; level += 1) text = `<${text}b>`;

    const result = stripTags(text);

    expect(result.passes).toBe(MAX_TAG_PASSES);
    expect(result.text).not.toMatch(/[<>]/);
  });
});

describe("plainText with stripTags", () => {
  it("keeps compared texts and drops real tags", () => {
    expect(plainText({ text: "Lux < 30 und Bewegung > 0", maxLength: 100 })).toBe(
      "Lux < 30 und Bewegung > 0",
    );
    expect(plainText({ text: "<b>Bad</b>licht", maxLength: 100 })).toBe("Badlicht");
    expect(plainText({ text: "Lux <b>30</b>", maxLength: 100, keepTags: true })).toBe(
      "Lux <b>30</b>",
    );
  });
});
