/**
 * HA writes the id first in every answer and event (`{"id":12,"type":"result",…}`), so the head
 * of a message too large to parse still names whose it is.
 */
const MESSAGE_HEAD = /^\s*\{\s*"id"\s*:\s*(\d+)/;
/** The type follows the id: a late answer (`"result"`) is no change in HA, an event may be one. */
const ANSWER_HEAD = /^\s*\{\s*"id"\s*:\s*\d+\s*,\s*"type"\s*:\s*"result"/;
const MESSAGE_HEAD_LENGTH = 64;
/** Logged for a message without a readable id. */
const UNKNOWN_SENDER = "unknown";

export type MessageHead = {
  /** The message's id; undefined when the head names none. */
  id: number | undefined;
  /** The id as text for the log, "unknown" without one. */
  sender: string;
  /** An answer to a command (`"type":"result"`), not an event. */
  isAnswer: boolean;
};

/** Reads only the first characters of a WebSocket message of HA, without parsing it. */
export function readMessageHead(raw: string): MessageHead {
  const head = raw.slice(0, MESSAGE_HEAD_LENGTH);
  const idText = MESSAGE_HEAD.exec(head)?.[1];

  return {
    id: idText === undefined ? undefined : Number(idText),
    sender: idText ?? UNKNOWN_SENDER,
    isAnswer: ANSWER_HEAD.test(head),
  };
}
