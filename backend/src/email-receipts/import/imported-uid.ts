import { createHash } from "crypto";

/**
 * The `uid` of a row the poll did not fetch: an imported email or an export
 * purchase. Pure, and free of the import service, so the pipeline can reach it
 * without an import cycle.
 */

const UID_MASK = (1n << 63n) - 1n;

/**
 * The stored `uid` of an imported message: the first 63 bits of SHA-256 of
 * `mid:<Message-ID, lower-case>` when it has a Message-ID, else of
 * `raw:<SHA-256 of its bytes>`. Positive and below 2^63, so it fits `bigint`.
 */
export function deriveImportedUid(
  messageId: string | null,
  source: Buffer,
): string {
  const id = messageId?.trim().toLowerCase();
  return id
    ? uidOfKey(`mid:${id}`)
    : deriveRawUid(createHash("sha256").update(source).digest("hex"));
}

/** The uid of a message identified by the SHA-256 (hex) of its bytes. */
export function deriveRawUid(sha256Hex: string): string {
  return uidOfKey(`raw:${sha256Hex}`);
}

/**
 * The uid of an export row (`exports/`): keyed `<source>:<external reference>`,
 * so it can never equal a `mid:` or `raw:` key of an imported email.
 */
export function deriveExportUid(source: string, reference: string): string {
  return uidOfKey(`${source}:${reference.trim().toLowerCase()}`);
}

function uidOfKey(key: string): string {
  const digest = createHash("sha256").update(key).digest();
  return (digest.readBigUInt64BE(0) & UID_MASK).toString();
}
