import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

type Config = Record<string, unknown>;

export type DeviceSwap = {
  /** The trigger's ID after the change: what its checks ask for. */
  id: string;
  /** The event entity before and after. */
  from: string;
  to: string;
  /** The value names ("button") the new entity is known to send. */
  keys: readonly string[];
};

/**
 * The checks "Taste prüfen …" made follow a new device at their trigger (0.17.0, Fund 33, review
 * K3): a copy for the second switch otherwise still checks the first switch's button, though its
 * ID already looks right. In every Wenn / Dann whose "Ausgelöst durch" asks for this trigger's ID
 * alone, each value check on the old entity (`condition: state` with an attribute, as
 * `planEventCheck` writes it) checks the new one. A value name the new device is not known to send
 * is left empty: the chip says "Wert fehlt", as after "Wert selbst eintragen". Everything else
 * stays: other conditions, checks in "und"/"oder", a Wenn / Dann that also asks for another ID.
 */
export function followDeviceChecks({ config, swap }: { config: Config; swap: DeviceSwap }): Config {
  const follow = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(follow);
    if (!isRecord(value)) return value;
    const copy = Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, follow(item)]),
    );

    return followBlock({ block: copy, swap });
  };

  return follow(config) as Config;
}

function followBlock({ block, swap }: { block: Config; swap: DeviceSwap }): Config {
  const conditions = block.if;
  if (!Array.isArray(conditions) || !asksOnlyFor({ conditions, id: swap.id })) return block;

  return {
    ...block,
    if: conditions.map((condition) => moved({ condition, swap }) ?? condition),
  };
}

/** The Wenn / Dann asks for this ID and no other one. */
function asksOnlyFor({ conditions, id }: { conditions: unknown[]; id: string }): boolean {
  const asked = conditions.filter((item) => isRecord(item) && item.condition === "trigger");

  return (
    asked.length > 0 &&
    asked.every((item) => {
      const ids = asList(isRecord(item) ? item.id : undefined);
      return ids.length === 1 && ids[0] === id;
    })
  );
}

/** A value check on the old entity, on the new one; null for every other condition. */
function moved({ condition, swap }: { condition: unknown; swap: DeviceSwap }): Config | null {
  if (!isRecord(condition) || condition.condition !== "state") return null;
  const { attribute } = condition;
  const entities = asList(condition.entity_id);
  const isCheck = entities.length === 1 && entities[0] === swap.from;
  if (!isCheck || typeof attribute !== "string" || attribute === "") return null;
  const isSent = swap.keys.includes(attribute);

  return {
    ...condition,
    // One entity or a list of one, as it was
    entity_id: Array.isArray(condition.entity_id) ? [swap.to] : swap.to,
    ...(isSent ? {} : { state: "" }),
  };
}
