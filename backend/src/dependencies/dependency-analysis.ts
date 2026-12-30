import { entityIdsIn } from "../common/utils/entity-ids";
import { isRecord } from "../common/utils/record";
import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";

/** What a flow does with an entity, in the order the UI groups them. */
export const DEPENDENCY_ROLE = {
  /** A trigger listens to it. */
  trigger: "trigger",
  /** A condition (or a wait) checks it. */
  condition: "condition",
  /** An action switches or sets it. */
  action: "action",
  /** A scene or group contains it. */
  member: "member",
  /** A template reads its value. */
  value: "value",
  /** An action starts it (script, scene, automation). */
  call: "call",
} as const;

export type DependencyRole = (typeof DEPENDENCY_ROLE)[keyof typeof DEPENDENCY_ROLE];

export const ROLE_ORDER: DependencyRole[] = Object.values(DEPENDENCY_ROLE);

/** Entity ID → what is done with it. */
export type RoleRefs = Map<string, Set<DependencyRole>>;

type Context = "trigger" | "condition" | "action";

/** Entity-ID-like words inside a template; overlapping, so `states.sensor.x` yields `sensor.x`. */
const TEMPLATE_ID = /(?=\b([a-z_]+\.[a-z0-9_]+)\b)/g;
const TEMPLATE_MARK = "{{";
/** A template helper's formula may do without an output block (`{% if … %}on{% endif %}`). */
const FORMULA_MARKS = [TEMPLATE_MARK, "{%"];
/** Domains an action starts rather than switches. */
const CALLED_DOMAINS = new Set(["script", "scene", "automation"]);
/** Script services that are not a call of one script ("script.turn_on" names it in the target). */
const SCRIPT_SERVICES = new Set(["turn_on", "turn_off", "toggle", "reload"]);
const SCRIPT_PREFIX = "script.";
/** Keys whose content is checked, not done, inside actions (if, choose, repeat, wait). */
const CONDITION_KEYS = new Set([
  "if",
  "conditions",
  "condition",
  "while",
  "until",
  "wait_for_trigger",
]);
const TOP_LEVEL: Record<string, Context> = {
  triggers: "trigger",
  trigger: "trigger",
  conditions: "condition",
  condition: "condition",
  actions: "action",
  action: "action",
  sequence: "action",
};

export type CollectRoleRefsOptions = {
  config: unknown;
  isKnown: (id: string) => boolean;
  /** What makes a text a template; `{{` when left out. */
  marks?: readonly string[];
};

/**
 * Every entity a flow config names, with what it does with each: plain IDs in `entity_id` fields
 * and targets, scripts called directly (`action: script.good_night`) and, inside templates, IDs of
 * entities that exist (`isKnown`), so that a word like `states.sensor` is not taken for one.
 */
export function collectRoleRefs({
  config,
  isKnown,
  marks = [TEMPLATE_MARK],
}: CollectRoleRefsOptions): RoleRefs {
  const isTemplate = (text: string): boolean => marks.some((mark) => text.includes(mark));
  const refs: RoleRefs = new Map();
  const add = ({ id, role }: { id: string; role: DependencyRole }): void => {
    const roles = refs.get(id) ?? new Set<DependencyRole>();
    roles.add(role);
    refs.set(id, roles);
  };
  const roleOf = ({ id, context }: { id: string; context: Context }): DependencyRole => {
    if (context !== "action") return context;
    return CALLED_DOMAINS.has(id.split(".")[0] ?? "")
      ? DEPENDENCY_ROLE.call
      : DEPENDENCY_ROLE.action;
  };
  const addIds = ({ value, context }: { value: unknown; context: Context }): void => {
    for (const id of entityIdsIn(value)) add({ id, role: roleOf({ id, context }) });
  };
  const addTemplateIds = ({ text, context }: { text: string; context: Context }): void => {
    for (const match of text.matchAll(TEMPLATE_ID)) {
      const id = match[1] ?? "";
      if (isKnown(id)) add({ id, role: context === "action" ? DEPENDENCY_ROLE.value : context });
    }
  };
  const walk = ({ node, context }: { node: unknown; context: Context }): void => {
    if (typeof node === "string") {
      if (isTemplate(node)) addTemplateIds({ text: node, context });
      return;
    }

    if (Array.isArray(node)) {
      node.forEach((item) => walk({ node: item, context }));
      return;
    }

    if (!isRecord(node)) return;

    // A condition block among actions (`- condition: state`) checks, it does not act.
    const own: Context =
      context === "action" && typeof node.condition === "string" ? "condition" : context;

    for (const [key, value] of Object.entries(node)) {
      if (key === "entity_id") {
        addIds({ value, context: own });
        if (typeof value === "string" && isTemplate(value))
          addTemplateIds({ text: value, context: own });
        continue;
      }

      if (
        own === "action" &&
        (key === "action" || key === "service") &&
        typeof value === "string"
      ) {
        if (value.startsWith(SCRIPT_PREFIX)) {
          const service = value.slice(SCRIPT_PREFIX.length);
          if (!SCRIPT_SERVICES.has(service)) add({ id: value, role: DEPENDENCY_ROLE.call });
        }
        continue;
      }

      walk({
        node: value,
        context: own === "action" && CONDITION_KEYS.has(key) ? "condition" : own,
      });
    }
  };

  if (isRecord(config)) {
    for (const [key, value] of Object.entries(config)) {
      // Top-level `action` / `condition` are the old plural keys, always lists there.
      walk({ node: value, context: TOP_LEVEL[key] ?? "action" });
    }
  }

  return refs;
}

/** Everything HA knows, to tell an entity ID from another word. */
type KnownEntities = { states: HaState[]; registry: HaEntityRegistryEntry[] };

export type DependencyIndexInput = KnownEntities & {
  /** Config of every automation and script, by entity ID. */
  configs: ReadonlyMap<string, unknown>;
};

/** User (automation, script, scene, group) → the entities it names, with roles. */
export type DependencyIndex = Map<string, RoleRefs>;

/**
 * What each config names, itself left out. Scripts called by their key (`script.<key>`, which stays
 * when the entity ID is renamed) are mapped to their entity ID.
 */
function indexOfConfigs(
  input: DependencyIndexInput & { marks?: readonly string[] },
): DependencyIndex {
  const known = new Set([
    ...input.states.map((state) => state.entity_id),
    ...input.registry.map((entry) => entry.entity_id),
  ]);
  const scriptByKey = new Map(
    input.registry
      .filter((entry) => entry.platform === "script")
      .map((entry) => [`${SCRIPT_PREFIX}${entry.unique_id}`, entry.entity_id]),
  );
  const resolve = (id: string): string => (known.has(id) ? id : (scriptByKey.get(id) ?? id));
  const index: DependencyIndex = new Map();

  for (const [userId, config] of input.configs) {
    const refs: RoleRefs = new Map();

    for (const [id, roles] of collectRoleRefs({
      config,
      isKnown: (candidate) => known.has(candidate),
      marks: input.marks,
    })) {
      const target = resolve(id);
      if (target === userId) continue;
      refs.set(target, new Set([...(refs.get(target) ?? []), ...roles]));
    }

    index.set(userId, refs);
  }

  return index;
}

/** Who uses what in the whole home: flows from their config, scenes and groups from their members. */
export function buildDependencyIndex(input: DependencyIndexInput): DependencyIndex {
  const index = indexOfConfigs(input);

  for (const state of input.states) {
    if (!/^(scene|group)\./.test(state.entity_id)) continue;

    const members = Array.isArray(state.attributes.entity_id) ? state.attributes.entity_id : [];
    const refs = memberRefs(
      members.filter(
        (member): member is string => typeof member === "string" && member !== state.entity_id,
      ),
    );

    if (refs.size > 0) index.set(state.entity_id, refs);
  }

  return index;
}

/**
 * What every template helper uses: the entities its formulas read and those its actions switch or
 * start. `formulas` are the stored values by entity ID, without the names of their fields: a field
 * of the weather kind is called "condition" and checks nothing.
 */
export function templateHelperIndex({
  states,
  registry,
  formulas,
}: KnownEntities & { formulas: ReadonlyMap<string, readonly unknown[]> }): DependencyIndex {
  const configs = new Map([...formulas].map(([id, values]) => [id, { actions: values }]));

  return indexOfConfigs({ states, registry, configs, marks: FORMULA_MARKS });
}

/** What a scene or group holds. */
export function memberRefs(memberIds: readonly string[]): RoleRefs {
  return new Map(memberIds.map((id) => [id, new Set([DEPENDENCY_ROLE.member])]));
}

/** Roles in display order. */
export function sortedRoles(roles: Iterable<DependencyRole>): DependencyRole[] {
  const set = new Set(roles);
  return ROLE_ORDER.filter((role) => set.has(role));
}
