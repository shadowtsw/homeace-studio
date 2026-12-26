/**
 * The version file of an own blueprint cannot be read: empty or cut off (a power loss), no gzip, or
 * no history inside (review 16.12., finding 6). Nothing overwrites it; "Versionsgeschichte neu
 * beginnen" keeps it under another name and starts anew. The API answers `409
 * BLUEPRINT_VERSIONS_BROKEN` with the file's name (`ApiExceptionFilter`).
 */
export class OwnHistoryBrokenError extends Error {
  constructor(
    /** The file's name in `blueprint-versions`, no folder. */
    readonly file: string,
    /** What went wrong, for the log. */
    readonly why: string,
  ) {
    super(`Version file ${file} cannot be read: ${why}`);
    this.name = "OwnHistoryBrokenError";
  }
}
