import { GATE_PROBLEM, type GateProblem } from "@/core/blueprints/import/blueprintFormat";

type Translate = (key: string, values?: Record<string, unknown>, plural?: number) => string;

/** Gate problems in a few plain groups; the codes only with the technical details. */
const PROBLEM_GROUP: Record<string, string> = {
  [GATE_PROBLEM.tooLarge]: "tooLarge",
  [GATE_PROBLEM.unsupportedDomain]: "domain",
  [GATE_PROBLEM.forbiddenTag]: "foreign",
  [GATE_PROBLEM.forbiddenKey]: "odd",
  [GATE_PROBLEM.tooManyAliases]: "odd",
  [GATE_PROBLEM.limit]: "odd",
  [GATE_PROBLEM.timeout]: "timeout",
  [GATE_PROBLEM.keyNotText]: "keyNotText",
};

/** A name from the file, shown as plain text and never longer than this. */
const MAX_SHOWN_NAME = 60;

/**
 * Why "Blueprint holen" refused a text, in one sentence. A key HomeAce does not know (0.17.0 test
 * finding 2: `visible` before HomeAce knew it) is named with the first input it sits at, never as
 * "YAML kaputt?"; the other places only as a number. Names are from the file: plain text, cut.
 *
 * @example refusalText({ problems: [{ code: "unknownKey", path:
 *   "blueprint.input.morning.input.morning_time.visible", params: { key: "visible" } }], t })
 *   // "Diese Blueprint nutzt etwas, das HomeAce noch nicht kennt: „visible“ bei „morning_time“."
 */
export function refusalText({ problems, t }: { problems: GateProblem[]; t: Translate }): string {
  const first = problems[0];
  if (first?.code === GATE_PROBLEM.unknownKey) {
    const key = shown(String(first.params?.key ?? lastPart(first.path)));
    const input = inputOf(first.path);
    const others =
      problems.filter((problem) => problem.code === GATE_PROBLEM.unknownKey).length - 1;
    const text = input
      ? t("blueprints.import.problems.unknownKeyAt", { key, input: shown(input) })
      : t("blueprints.import.problems.unknownKey", { key });
    return others > 0
      ? `${text} ${t("blueprints.import.problems.morePlaces", { count: others }, others)}`
      : text;
  }
  if (first?.code === GATE_PROBLEM.badVisible) {
    const input = inputOf(first.path);
    return input
      ? t("blueprints.import.problems.badVisibleAt", { input: shown(input) })
      : t("blueprints.import.problems.badVisible");
  }

  const group = first ? (PROBLEM_GROUP[first.code] ?? "unreadable") : "unreadable";
  const line = first?.params?.line;
  const text = t(`blueprints.import.problems.${group}`);
  return typeof line === "number" ? `${text} ${t("blueprints.import.line", { line })}` : text;
}

/**
 * The input a gate path points into: the key after the last `input` of the header
 * (`blueprint.input.sec.input.morning_time.visible` → "morning_time"); null outside the inputs.
 */
function inputOf(path: string): string | null {
  const parts = path.split(".");
  if (parts[0] !== "blueprint" || parts[1] !== "input") return null;
  let input: string | null = null;
  for (let index = 1; index < parts.length - 1; index += 1)
    if (parts[index] === "input") input = parts[index + 1] ?? null;
  return input;
}

function lastPart(path: string): string {
  return path.split(".").at(-1) ?? "";
}

function shown(text: string): string {
  return [...text].slice(0, MAX_SHOWN_NAME).join("");
}
