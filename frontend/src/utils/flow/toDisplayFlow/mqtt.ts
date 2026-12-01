import type { CatalogEntry, CatalogField } from "@/types/editor";

import type { Context } from "./context";

export const MQTT_KEY = "mqtt";

/**
 * What an MQTT trigger can hold. HA describes topic and payload, and only once the trigger was used or
 * its integration runs; it has words for them only with the integration. The other fields it takes
 * without describing them.
 */
export function mqttEntry(context: Context): CatalogEntry {
  const { labels, titles } = context.texts;
  const described = context.catalog?.triggers[MQTT_KEY];
  const ownField = (key: string, options: Partial<CatalogField>): CatalogField => ({
    name: labels[key] ?? key,
    description: null,
    required: false,
    selector: { text: {} },
    ...options,
  });

  const ownFields = {
    topic: ownField("topic", { required: true }),
    payload: ownField("payload", {}),
  };
  const fields = Object.entries(described?.fields ?? ownFields).map(
    ([key, field]): [string, CatalogField] => [
      key,
      { ...field, name: field.name ?? labels[key] ?? key },
    ],
  );
  const hasName = described !== undefined && described.name !== MQTT_KEY;

  return {
    name: hasName ? described.name : (titles.mqtt ?? MQTT_KEY),
    description: described?.description ?? null,
    target: null,
    fields: {
      ...Object.fromEntries(fields),
      value_template: ownField("value_template", { selector: { template: {} } }),
      qos: ownField("qos", { selector: { number: { min: 0, max: 2, step: 1 } } }),
      encoding: ownField("encoding", {}),
    },
  };
}
