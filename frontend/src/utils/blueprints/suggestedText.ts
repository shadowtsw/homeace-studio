type Translate = (key: string, values?: Record<string, unknown>) => string;

/**
 * The note under a value HomeAce filled in: it was the only fitting thing in the chosen area, or in
 * the whole home when no area is chosen (review finding R36-11: it said "im Bereich" without one).
 * An area that is gone counts as none.
 *
 * @example suggestedText({ areaId: "kitchen", areas: [{ areaId: "kitchen", name: "Küche" }], t })
 *   // "Vorschlag: das einzige Passende in „Küche“"
 */
export function suggestedText({
  areaId,
  areas,
  t,
}: {
  areaId: string | null;
  areas: { areaId: string; name: string }[];
  t: Translate;
}): string {
  const area = areaId ? areas.find((item) => item.areaId === areaId)?.name : undefined;
  return area ? t("blueprints.fill.suggested.area", { area }) : t("blueprints.fill.suggested.home");
}
