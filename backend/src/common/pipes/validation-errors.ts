import { BadRequestException } from "@nestjs/common";
import type { ValidationError, ValidationOptions } from "class-validator";

import { apiError, type ApiErrorPayload } from "src/common/api/api-response";
import { isRecord } from "src/common/utils/record";
import { isKnownMessageId } from "src/messages/catalog";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";

type FieldError = NonNullable<ApiErrorPayload["fields"]>[number];

/**
 * Words of its own for a limit the user can run into, e.g. "Höchstens 50 Labels auf einmal."
 * instead of "Die Eingaben sind nicht gültig.". The app shows only the error's message.
 */
export type OwnMessage = {
  message: MessageId;
  params?: Record<string, string | number>;
  /** Where the words depend on what was sent: these in its place. */
  of?: (value: unknown) => OwnMessage;
};

/** Options for a class-validator constraint whose refusal becomes the error's message. */
export function withOwnMessage(own: OwnMessage): ValidationOptions {
  return { context: { ownMessage: own } };
}

/**
 * Builds a `VALIDATION_FAILED` error with one entry per failed constraint. A failed constraint
 * with its own message (withOwnMessage) gives the error that message instead, the fields stay.
 */
export function createValidationException(errors: ValidationError[]): BadRequestException {
  const fields = errors.flatMap((error) => collectFieldErrors({ error, parentPath: "" }));
  const own = errors.map(ownMessageOf).find((found) => found !== undefined);
  const params = own?.params ? { params: own.params } : {};

  return new BadRequestException(
    apiError({
      message: own?.message ?? MESSAGE_ID.validationFailed,
      details: { fields, ...params },
    }),
  );
}

/** The own message of the first failed constraint that has one, this field's or a nested one's. */
function ownMessageOf(error: ValidationError): OwnMessage | undefined {
  for (const context of Object.values(error.contexts ?? {})) {
    const own: unknown = isRecord(context) ? context.ownMessage : undefined;
    if (isRecord(own) && typeof own.message === "string" && isKnownMessageId(own.message)) {
      const found = own as OwnMessage;
      return found.of?.(error.value) ?? found;
    }
  }

  return (error.children ?? []).map(ownMessageOf).find((found) => found !== undefined);
}

function collectFieldErrors({
  error,
  parentPath,
}: {
  error: ValidationError;
  parentPath: string;
}): FieldError[] {
  const field = parentPath ? `${parentPath}.${error.property}` : error.property;
  const constraintNames = Object.keys(error.constraints ?? {});
  const ownErrors = constraintNames.map((constraintName) => ({
    field,
    message: toMessageId(constraintName),
  }));
  const childErrors = (error.children ?? []).flatMap((child) =>
    collectFieldErrors({ error: child, parentPath: field }),
  );

  return [...ownErrors, ...childErrors];
}

/**
 * class-validator names constraints in camelCase (`isString`); message IDs are UPPER_SNAKE_CASE.
 */
function toMessageId(constraintName: string): MessageId {
  const candidate = constraintName.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();

  return isKnownMessageId(candidate) ? candidate : MESSAGE_ID.invalidValue;
}
