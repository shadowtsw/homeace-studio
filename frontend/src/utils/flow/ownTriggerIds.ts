/**
 * The trigger IDs HomeAce gives when a value of an event is checked (0.17.0, Fund 18 and 33):
 * "<device> · <kind>", with " 2", " 3" … when another trigger of the flow has that one already.
 * It is HA's own field; HA only compares it, the text is for people to read.
 */

/** Between the name and the kind: "Living room dimmer · press_release". */
const SEPARATOR = " · ";

/** The number {@link freeTriggerId} puts after a taken ID: 2 and up. */
const COUNTER = / (?:[2-9]|[1-9]\d+)$/;

/** The ID HomeAce gives a trigger of this kind: "Living room dimmer · press_release". */
export const ownTriggerId = ({ name, eventType }: { name: string; eventType: string }): string =>
  `${name}${SEPARATOR}${eventType}`;

/** The ID itself when no other trigger has it, else the first free one with " 2", " 3" … */
export function freeTriggerId({
  base,
  taken,
}: {
  base: string;
  taken: ReadonlySet<string>;
}): string {
  if (!taken.has(base)) return base;

  let number = 2;
  while (taken.has(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

/**
 * The name and the kind of an ID in HomeAce's form for one of these kinds; null for every other ID
 * (one the user chose). The name is read as it stands: the device may have another name by now.
 *
 * @example ownTriggerIdParts({ id: "Hall dimmer · hold 2", eventTypes: ["hold"] })
 * // { name: "Hall dimmer", eventType: "hold" }
 */
export function ownTriggerIdParts({
  id,
  eventTypes,
}: {
  id: string;
  eventTypes: readonly string[];
}): { name: string; eventType: string } | null {
  // Without the counter only after the ID as it is: a kind may end in a number itself
  for (const form of [id, id.replace(COUNTER, "")]) {
    for (const eventType of eventTypes) {
      const end = `${SEPARATOR}${eventType}`;
      if (eventType !== "" && form.endsWith(end) && form.length > end.length) {
        return { name: form.slice(0, -end.length), eventType };
      }
    }
  }

  return null;
}
