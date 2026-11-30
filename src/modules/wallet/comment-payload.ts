// comment-payload.ts — builds the BOC payload a TON wallet needs to attach a
// plain text comment to a transfer.
//
// This used to call @ton/core's beginCell(), which pulls the whole library
// (~649 kB) into the wallet chunk and depends on Node's Buffer. In the browser
// Buffer does not exist, so the lazily loaded wallet module threw
// "Buffer is not defined" and the app went blank. A payment comment is a single
// cell with no references and byte-aligned bits, so it can be serialised here
// in a few dozen lines with no dependency and no Buffer.

const BOC_MAGIC = [0xb5, 0xee, 0x9c, 0x72];
/** Comment payloads above this size would need snake cells; intents are short. */
export const MAX_COMMENT_BYTES = 120;

const CRC32C_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1;
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

function crc32c(bytes: number[]): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC32C_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8Bytes(value: string): number[] {
  const encoded = new TextEncoder().encode(value);
  return Array.from(encoded);
}

/**
 * Serialise a text comment as an ordinary BOC holding one cell with no
 * references, matching what @ton/core's
 * `beginCell().storeUint(0, 32).storeStringTail(comment).endCell().toBoc()`
 * produces.
 */
export function commentBocBytes(comment: string): number[] {
  const text = utf8Bytes(comment);
  if (text.length > MAX_COMMENT_BYTES) {
    throw new Error('Payment comment is too long.');
  }
  // 32 zero bits (the op code that marks a plain comment) then the UTF-8 text.
  const dataBits = 32 + text.length * 8;
  const dataBytes = dataBits / 8;
  const cellData = new Uint8Array(dataBytes);
  cellData.set(text, 4);

  const totalCellSize = 2 + dataBytes; // descriptor (d1, d2) + data
  const body: number[] = [
    ...BOC_MAGIC,
    0x41, // no index, crc32c present, one cell, one root, one-byte counts
    0x01, // size of cell/root counters in bytes
    0x01, // one cell
    0x01, // one root
    0x00, // no absent cells
    totalCellSize,
    0x00, // root cell index
    0x00, // d1: no refs, no exotic
    (dataBytes * 2) & 0xff, // d2: bit length, byte aligned
    ...Array.from(cellData),
  ];

  const crc = crc32c(body);
  return [...body, crc & 0xff, (crc >>> 8) & 0xff, (crc >>> 16) & 0xff, (crc >>> 24) & 0xff];
}

/** Base64 text payload for a TON Connect message. */
export function buildCommentPayload(comment: string): string {
  const bytes = commentBocBytes(comment);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
