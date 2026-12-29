import { Logger } from "@nestjs/common";
import { readFileSync } from "node:fs";

import { isRecord } from "../../common/utils/record";
import { ADMIN_ONLY_OPTION } from "./admin-only.constants";

/** Where the Supervisor writes what is set under the app's "Configuration" in HA, at every start. */
const APP_OPTIONS_FILE = "/data/options.json";

/** The start log's line while the switch is off. */
export const ADMIN_ONLY_OFF_TEXT =
  `"${ADMIN_ONLY_OPTION}" is off in the app's configuration: HomeAce Studio opens for every user of ` +
  "Home Assistant, not for administrators only. Turn it on again and restart the app";

function readOption(file: string): unknown {
  const options: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isRecord(options)) throw new Error("no object with options");

  return options[ADMIN_ONLY_OPTION];
}

/**
 * Whether the switch "Nur für Administratoren" of the app's configuration is on. It is the way back
 * in when the check itself ever keeps an administrator out, so it is read before anything else and
 * needs neither HomeAce's page nor HA's answer.
 *
 * Only a written `false` turns it off: without the file, without the option or with anything else in
 * it, it is on.
 */
export function isAdminOnlyOn({
  file = APP_OPTIONS_FILE,
  logger = new Logger("AdminOnly"),
}: { file?: string; logger?: Pick<Logger, "warn"> } = {}): boolean {
  let option: unknown;
  try {
    option = readOption(file);
  } catch (error) {
    // Only the kind of trouble: a parser's message may quote the file
    const code = (error as NodeJS.ErrnoException).code ?? (error as Error).name;
    logger.warn(`Could not read the app's options (${code}): "${ADMIN_ONLY_OPTION}" stays on`);
    return true;
  }
  if (option !== false) return true;

  logger.warn(ADMIN_ONLY_OFF_TEXT);
  return false;
}
