import type { MessageId } from "src/messages/message-ids";
import type { EntityRename } from "../../ha/recent-renames";

/** Envelope of every response (see docs/api.md). */
export interface ApiResponse<T = unknown> {
  message: MessageId;
  error: boolean;
  data: T | null;
  /** Only while HA starts: something may still be missing from the list in `data` (`HaList`). */
  isHaStarting?: true;
  /** Lists of HA only: entities with a new ID; left out when there is none (`RecentRenames`). */
  renamed?: EntityRename[];
}

/**
 * Payload for exceptions that carry a message ID, e.g.
 * `new NotFoundException(apiError(MESSAGE_ID.notFound, { params: { id } }))`.
 * Everything except `message` ends up in `ApiResponse.data`.
 */
export interface ApiErrorPayload {
  message: MessageId;
  params?: Record<string, string | number>;
  fields?: { field: string; message: MessageId }[];
  /** Codes the frontend words itself, e.g. why the blueprint gate refused a file (core GATE_PROBLEM). */
  problems?: { code: string; path: string; params?: Record<string, string | number> }[];
}

export type ApiErrorOptions = {
  message: MessageId;
  details?: Omit<ApiErrorPayload, "message">;
};

export function apiError({ message, details = {} }: ApiErrorOptions): ApiErrorPayload {
  return { message, ...details };
}
