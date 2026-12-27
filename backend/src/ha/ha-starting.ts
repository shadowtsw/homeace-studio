import { HaCommandError } from "./ha-command.error";
import { HaUnreachableError } from "./ha-unreachable.error";
import { HA_COMMAND } from "./ha.constants";

/** HA's error code for a WebSocket command nothing has registered (yet). */
export const HA_UNKNOWN_COMMAND_CODE = "unknown_command";

/** `state` in the answer of `get_config` once HA has started ("NOT_RUNNING", "STARTING" before). */
const HA_STATE_RUNNING = "RUNNING";

/** The `state` HA gives itself when it is not "RUNNING"; null when it runs or does not say. */
function notRunningStateOf(config: unknown): string | null {
  const state = (config as { state?: unknown } | null | undefined)?.state;
  return typeof state === "string" && state !== HA_STATE_RUNNING ? state : null;
}

/** Whether HA says it is starting or stopping. False when it cannot be asked or does not say. */
export async function isHaStarting(askConfig: () => Promise<unknown>): Promise<boolean> {
  const config = await askConfig().catch(() => null);
  return notRunningStateOf(config) !== null;
}

type StartingCheck = {
  /** What HA answered the command with. */
  error: HaCommandError;
  /** The command that got it. */
  type: string;
  /** Asks HA's `get_config`; HA knows that command from its first moment. */
  askConfig: () => Promise<unknown>;
};

/**
 * The error a refused command fails with. While HA starts it takes the connection already, but the
 * integrations that load late (automation, script, trace, blueprint) have not registered their
 * commands: `automation/config` is answered with "Unknown command" for some seconds, on a slow
 * machine for longer. That is "HA not reachable yet", not an unexpected error (0.17.3): so for this
 * one code HA is asked once whether it is still starting.
 *
 * Only a `state` HA names and that is not "RUNNING" makes it a {@link HaUnreachableError}. A
 * started HA that does not know the command (an old HA, an integration not set up), an answer
 * without a state, or no answer to the question in time all keep the command's own error. When HA
 * went away again while asked, that is what is said.
 */
export async function errorOfRefusal({ error, type, askConfig }: StartingCheck): Promise<Error> {
  if (error.code !== HA_UNKNOWN_COMMAND_CODE || type === HA_COMMAND.getConfig) return error;

  let state: string | null;
  try {
    state = notRunningStateOf(await askConfig());
  } catch (askError) {
    return askError instanceof HaUnreachableError ? askError : error;
  }
  if (state === null) return error;

  return new HaUnreachableError(`Home Assistant is still starting (${state}): "${type}"`, {
    cause: error,
  });
}
