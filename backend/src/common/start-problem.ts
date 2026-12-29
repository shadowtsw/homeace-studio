import { Logger } from "@nestjs/common";

/**
 * Something the person who runs HomeAce can put right: the message says how. The start then ends with
 * this one line in the log instead of Node's crash report with code and stack trace around it.
 */
export class StartProblem extends Error {
  override readonly name = "StartProblem";
}

export type EndStartOptions = {
  logError?: (message: string) => void;
  exit?: (code: number) => void;
};

/**
 * What `main.ts` does when the start fails.
 *
 * @throws every other error unchanged: a fault in HomeAce keeps its stack trace.
 */
export function endStart(
  error: unknown,
  {
    logError = (message) => new Logger("Bootstrap").error(message),
    exit = (code) => process.exit(code),
  }: EndStartOptions = {},
): void {
  if (!(error instanceof StartProblem)) throw error;

  logError(error.message);
  exit(1);
}
