import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/**
 * A hidden value on its way through the browser: the scene editor holds the whole scene and sends it
 * back to save it, so it gets the value sealed. The keys live as long as this process and are written
 * nowhere; after a restart an old seal does not open any more (`openedSceneValues`).
 */
const SEAL_KEY = randomBytes(32);
const NONCE_KEY = randomBytes(32);
const CIPHER = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/** Values are filled up to a multiple of this, so a seal does not tell how long the value is. */
const BLOCK_BYTES = 1024;
/** Ends the value; the filling behind it is zeros. JSON never has a raw line break. */
const END_OF_VALUE = "\n";

export type SealOptions = {
  /** A seal opens only for the entity it was made for. */
  entityId: string;
  value: unknown;
};

/**
 * Seals a value of a scene. The same value of the same entity gives the same seal: the editor
 * compares scenes by their text to tell whether anything changed.
 */
export function sealValue({ entityId, value }: SealOptions): string {
  const text = Buffer.from(JSON.stringify(value) + END_OF_VALUE, "utf8");
  const filled = Buffer.alloc(Math.ceil(text.length / BLOCK_BYTES) * BLOCK_BYTES);
  text.copy(filled);

  // Not random: made from the value itself, so no two values ever share one
  const nonce = createHmac("sha256", NONCE_KEY)
    .update(JSON.stringify([entityId, value]))
    .digest()
    .subarray(0, NONCE_BYTES);
  const cipher = createCipheriv(CIPHER, SEAL_KEY, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(entityId, "utf8"));
  const sealed = Buffer.concat([cipher.update(filled), cipher.final()]);

  return Buffer.concat([nonce, cipher.getAuthTag(), sealed]).toString("base64url");
}

/** What a seal holds, or null when it is none of this process or of another entity. */
export function openSeal({
  entityId,
  seal,
}: {
  entityId: string;
  seal: string;
}): { value: unknown } | null {
  const bytes = Buffer.from(seal, "base64url");
  if (bytes.length < NONCE_BYTES + TAG_BYTES + BLOCK_BYTES) return null;

  const nonce = bytes.subarray(0, NONCE_BYTES);
  const tag = bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(CIPHER, SEAL_KEY, nonce, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(entityId, "utf8"));
  decipher.setAuthTag(tag);

  try {
    const sealed = bytes.subarray(NONCE_BYTES + TAG_BYTES);
    const filled = Buffer.concat([decipher.update(sealed), decipher.final()]).toString("utf8");
    const value: unknown = JSON.parse(filled.slice(0, filled.indexOf(END_OF_VALUE)));
    return { value };
  } catch {
    // Not sealed with this key (HomeAce restarted since) or changed on the way: the caller says so
    return null;
  }
}
