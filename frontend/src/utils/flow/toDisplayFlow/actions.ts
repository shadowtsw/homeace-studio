import type { BlockSection, DisplayBlock, DisplayBranch } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { CLASSIC_ICON, iconForKey, iconForSection } from "../blockIcons";
import { parsePath } from "../configPath";
import { genericBlock, unknownBlock } from "./blocks";
import { addableClassic, classicDefaults } from "./classicChips";
import { classicValues } from "./classicValues";
import {
  addTarget,
  asText,
  baseBlock,
  join,
  KEY_SEPARATOR,
  listBlocks,
  unlabeled,
  type BlockListOptions,
  type BlockOptions,
} from "./context";
import { deviceBlock, isDeviceAction } from "./devices";
import { withCountWay } from "./formulaWay";
import { dataKeyOf } from "./keptParts";
import { entityChip } from "./targetChips";
import { actionTemplateOf, templateActionBlock } from "./templateAction";
import { conditionBlock, conditionBlocks, groupOf, triggerBlocks } from "./triggers";

/** The conditions a repeat can run by: a list, a single one or a template, as HA takes them. */
const REPEAT_CONDITIONS = ["while", "until"];

/** A block of a hand-made kind ("delay", "if", …) without chips or branches yet. */
type MakeBlock = (kind: string) => DisplayBlock;

/** A branch whose blocks all come from one list of the given section. */
type MakeBranch = (options: { label: string; section: BlockSection; key: string }) => DisplayBranch;

/** Builds the blocks of a list by the section they belong to. */
const LIST_BUILDERS: Record<BlockSection, (options: BlockListOptions) => DisplayBlock[]> = {
  trigger: triggerBlocks,
  condition: conditionBlocks,
  action: actionBlocks,
};

export function actionBlocks({ value, path, context }: BlockListOptions): DisplayBlock[] {
  return listBlocks({
    value,
    path,
    context,
    build: ({ raw, id }) => actionBlock({ raw: asRecord(raw), id, context }),
  });
}

function actionBlock({ raw, id, context }: BlockOptions): DisplayBlock {
  // HA's order: a device action wins over a call of an action and most other steps
  if (isDeviceAction(raw)) return deviceBlock({ section: "action", raw, id, context });

  // A template as its name, which may contain a dot as well
  const template = actionTemplateOf(raw);
  if (template !== undefined) return templateActionBlock({ raw, id, context, template });

  const service = asText(raw.action) ?? asText(raw.service);

  if (service?.includes(KEY_SEPARATOR)) {
    return genericBlock({
      section: "action",
      key: service,
      raw,
      valuesKey: dataKeyOf(raw),
      id,
      context,
    });
  }

  const isCondition = "condition" in raw || groupOf(raw) !== null;
  if (isCondition) return conditionBlock({ value: raw, id, context, isAction: true });

  return (
    structuralBlock({ raw, id, context }) ?? unknownBlock({ section: "action", raw, id, context })
  );
}

/** Delay, if, choose, repeat, … : HA tells them apart by the key they contain. */
function structuralBlock({ raw, id, context }: BlockOptions): DisplayBlock | null {
  const { texts } = context;
  const make: MakeBlock = (kind) =>
    baseBlock({
      section: "action",
      icon: CLASSIC_ICON[kind] ?? iconForSection("action"),
      title: texts.titles[kind] ?? kind,
      id,
      raw,
    });
  const branch: MakeBranch = ({ label, section, key }) => {
    const path = join(id, key);
    const blocks = LIST_BUILDERS[section]({ value: raw[key], path, context });

    return { label: texts.labels[label] ?? label, blocks, add: [addTarget({ section, path })] };
  };

  if ("delay" in raw) {
    const block = make("delay");
    block.chips = unlabeled(classicValues({ raw, fields: ["delay"], kind: "delay", id, context }));
    return block;
  }

  /** "Sonst" of a Wenn (`else`) or of "Auswählen" (`default`): its branch, else offered to add. */
  const fallback = (key: "else" | "default") => {
    const path = [...parsePath(id), key];
    if (!raw[key]) return { branches: [], adds: [{ kind: "fallback", path } as const] };
    const shown = branch({ label: key, section: "action", key });
    return { branches: [{ ...shown, place: { kind: "fallback", path } as const }], adds: [] };
  };

  if ("if" in raw) {
    const block = make("if");
    const otherwise = fallback("else");
    block.branches = [
      branch({ label: "if", section: "condition", key: "if" }),
      branch({ label: "thenBranch", section: "action", key: "then" }),
      ...otherwise.branches,
    ];
    block.branchAdds = otherwise.adds;
    return block;
  }

  if ("choose" in raw) {
    const block = make("choose");
    const otherwise = fallback("default");
    const options = asList(raw.choose);
    const count = options.length;
    const optionOf = (option: unknown, at: number) =>
      optionBranch({ option, id: join(join(id, "choose"), at), context, at, count });
    block.branches = [...options.map(optionOf), ...otherwise.branches];
    const listPath = [...parsePath(id), "choose"];
    block.branchAdds = [{ kind: "option", listPath, number: count + 1 }, ...otherwise.adds];
    return block;
  }

  return loopOrWaitBlock({ raw, id, context, make, branch });
}

type OptionOptions = Omit<BlockOptions, "raw"> & { option: unknown; at: number; count: number };

/**
 * An option of "Auswählen": its conditions and its actions, each a list with a heading of its own,
 * so a drop goes where it is aimed (0.17.0, Fund 40); its place lets its ⋮ move or remove it.
 */
function optionBranch({ option, id, context, at, count }: OptionOptions): DisplayBranch {
  const { labels } = context.texts;
  const lists = [
    { section: "condition", key: "conditions", label: labels.optionConditions ?? "conditions" },
    { section: "action", key: "sequence", label: labels.optionActions ?? "actions" },
  ] as const;
  return {
    label: `${labels.option ?? "option"} ${at + 1}`,
    blocks: lists.flatMap(({ section, key }) =>
      LIST_BUILDERS[section]({ value: asRecord(option)[key], path: join(id, key), context }),
    ),
    add: lists.map(({ section, key, label }) => ({
      ...addTarget({ section, path: join(id, key) }),
      label,
    })),
    place: { kind: "option", listPath: parsePath(id).slice(0, -1), index: at, count },
  };
}

type LoopOrWaitBlockOptions = BlockOptions & {
  make: MakeBlock;
  branch: MakeBranch;
};

function loopOrWaitBlock({
  raw,
  id,
  context,
  make,
  branch,
}: LoopOrWaitBlockOptions): DisplayBlock | null {
  const { texts } = context;

  if ("repeat" in raw) {
    const repeat = asRecord(raw.repeat);
    const block = make("repeat");
    const repeatId = join(id, "repeat");
    const sequencePath = join(id, "repeat.sequence");
    // "solange" / "bis" are conditions like those of an if, before the sequence as in HA's editor
    const conditions = REPEAT_CONDITIONS.filter((key) => key in repeat).map(
      (key): DisplayBranch => {
        const path = join(repeatId, key);

        return {
          label: texts.labels[key] ?? key,
          blocks: conditionBlocks({ value: repeat[key], path, context }),
          add: [addTarget({ section: "condition", path })],
        };
      },
    );
    block.chips = classicValues({
      raw: repeat,
      fields: ["count", "for_each"],
      kind: "repeat",
      id: repeatId,
      context,
    }).map((chip) => withCountWay(chip, texts));
    block.branches = [
      ...conditions,
      {
        label: texts.labels.sequence ?? "sequence",
        blocks: actionBlocks({ value: repeat.sequence, path: sequencePath, context }),
        add: [addTarget({ section: "action", path: sequencePath })],
      },
    ];
    return block;
  }

  if ("parallel" in raw || "sequence" in raw) {
    const kind = "parallel" in raw ? "parallel" : "sequence";
    const block = make(kind);
    block.branches = [branch({ label: kind, section: "action", key: kind })];
    return block;
  }

  if ("wait_for_trigger" in raw || "wait_template" in raw) {
    const block = make("wait");
    const isWaitingForTrigger = "wait_for_trigger" in raw;
    const wait = { raw, kind: "wait", id, context };
    block.chips = classicValues({
      ...wait,
      fields: ["wait_template", "timeout", "continue_on_timeout"],
    });
    block.defaults = classicDefaults({ ...wait, fields: ["continue_on_timeout"] });
    block.addable = addableClassic({ ...wait, fields: ["timeout"] });
    block.branches = isWaitingForTrigger
      ? [branch({ label: "until", section: "trigger", key: "wait_for_trigger" })]
      : [];
    return block;
  }

  if ("variables" in raw) {
    const block = make("variables");
    block.chips = Object.keys(asRecord(raw.variables)).map((name) => ({
      kind: "text",
      text: name,
    }));
    return block;
  }

  if ("stop" in raw) {
    const block = make("stop");
    const stop = { raw, kind: "stop", id, context };
    block.chips = [
      ...unlabeled(classicValues({ ...stop, fields: ["stop"], required: ["stop"] })),
      ...classicValues({ ...stop, fields: ["error", "response_variable"] }),
    ];
    block.defaults = classicDefaults({ ...stop, fields: ["error"] });
    block.addable = addableClassic({ ...stop, fields: ["response_variable"] });
    return block;
  }

  if ("set_conversation_response" in raw) {
    const kind = "set_conversation_response";
    const block = make(kind);
    const response = { raw, fields: [kind], kind, id, context };
    block.chips = unlabeled(classicValues({ ...response, required: [kind] }));
    return block;
  }

  if ("event" in raw) {
    const block = make("event");
    block.chips = unlabeled(classicValues({ raw, fields: ["event"], kind: "event", id, context }));
    return block;
  }

  if ("scene" in raw) {
    const block = baseBlock({
      section: "action",
      icon: iconForKey({ key: "scene", section: "action" }),
      title: texts.titles.scene ?? "scene",
      id,
      raw,
    });
    const scenePath = [...parsePath(id), "scene"];
    block.chips = [
      entityChip({
        value: raw.scene,
        path: scenePath,
        domains: ["scene"],
        isMultiple: false,
        isRemovable: false,
        context,
      }),
    ];
    return block;
  }

  return null;
}
