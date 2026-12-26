import { NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";

/** 404 `VERSIONS_UNSUPPORTED`: the entry keeps no versions (a helper, a flow from a package). */
export function unsupported(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.versionsUnsupported, details: { params: { entityId } } }),
  );
}

/** 404 `VERSION_NOT_FOUND`. */
export function versionNotFound(versionId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.versionNotFound, details: { params: { versionId } } }),
  );
}
