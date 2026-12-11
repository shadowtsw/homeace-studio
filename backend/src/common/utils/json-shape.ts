export type JsonShapeLimits = {
  /** Containers inside each other. */
  maxDepth: number;
  /** Values in the whole text: every member value and every array item, containers included. */
  maxValues: number;
  /** Keys of one object. */
  maxKeysPerObject: number;
};

export const JSON_SHAPE_EXCEEDED = {
  depth: "depth",
  values: "values",
  keysPerObject: "keysPerObject",
} as const;
export type JsonShapeExceeded = (typeof JSON_SHAPE_EXCEEDED)[keyof typeof JSON_SHAPE_EXCEEDED];

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const OPEN_OBJECT = 0x7b;
const CLOSE_OBJECT = 0x7d;
const OPEN_ARRAY = 0x5b;
const CLOSE_ARRAY = 0x5d;
const COLON = 0x3a;
const COMMA = 0x2c;
const SPACE = 0x20;
const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
/** Stands for an open array on the stack; an open object holds its key count instead. */
const ARRAY = -1;

const isBlank = (byte: number): boolean =>
  byte === SPACE || byte === TAB || byte === LINE_FEED || byte === CARRIAGE_RETURN;

/**
 * Which limit a JSON text passes, counted in one pass over its bytes without parsing it: strings
 * are skipped, every other byte is looked at once. Broken JSON is counted as far as it goes; the
 * parser refuses it afterwards.
 *
 * @returns The first limit passed, or null when the text stays within all of them.
 */
export function exceededShapeOf({
  bytes,
  limits,
}: {
  bytes: Uint8Array;
  limits: JsonShapeLimits;
}): JsonShapeExceeded | null {
  const open: number[] = [];
  let values = 0;
  let isInString = false;
  let isAtFirstItem = false;

  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];

    if (isInString) {
      if (byte === BACKSLASH) index += 1;
      else if (byte === QUOTE) isInString = false;
      continue;
    }
    if (isBlank(byte)) continue;

    // An array's first item has no comma before it
    if (isAtFirstItem) {
      isAtFirstItem = false;
      if (byte !== CLOSE_ARRAY) values += 1;
    }

    switch (byte) {
      case QUOTE:
        isInString = true;
        break;
      case OPEN_OBJECT:
      case OPEN_ARRAY:
        open.push(byte === OPEN_ARRAY ? ARRAY : 0);
        if (open.length > limits.maxDepth) return JSON_SHAPE_EXCEEDED.depth;
        isAtFirstItem = byte === OPEN_ARRAY;
        break;
      case CLOSE_OBJECT:
      case CLOSE_ARRAY:
        open.pop();
        break;
      case COLON: {
        values += 1;
        const keys = open[open.length - 1];
        if (keys !== undefined && keys !== ARRAY) {
          open[open.length - 1] = keys + 1;
          if (keys + 1 > limits.maxKeysPerObject) return JSON_SHAPE_EXCEEDED.keysPerObject;
        }
        break;
      }
      case COMMA:
        if (open[open.length - 1] === ARRAY) values += 1;
        break;
    }

    if (values > limits.maxValues) return JSON_SHAPE_EXCEEDED.values;
  }

  return null;
}
