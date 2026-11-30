// comment-payload.test.mjs — the Gram payment comment payload must be a valid
// BOC that a TON wallet accepts, and it must match @ton/core byte for byte.
//
// Regression guard: the payload used to come from @ton/core, which needs Node's
// Buffer. In the browser that threw "Buffer is not defined" while the lazily
// loaded wallet module was being parsed, which blanked the whole app after the
// grid flashed.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { beginCell } = require('@ton/core');

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.join(here, '..', 'src', 'modules', 'wallet', 'comment-payload.ts');

/** Strip the small amount of TypeScript the module uses so Node can run it. */
function loadPayloadModule() {
  let source = readFileSync(sourcePath, 'utf8');
  source = source
    .replace(/export const MAX_COMMENT_BYTES[\s\S]*?;/, 'export const MAX_COMMENT_BYTES = 120;')
    .replace(/! \^/g, ' ^')
    .replace(/: Uint32Array/g, '')
    .replace(/: number\[\]/g, '')
    .replace(/: string/g, '')
    .replace(/: number/g, '')
    // Drop the btoa-based helper, which the test does not need.
    .replace(/\/\*\* Base64 text payload[\s\S]*$/, '')
    .replace(/export function commentBocBytes/, 'function commentBocBytes')
    + '\nexport { commentBocBytes };\n';
  const dataUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
  return import(dataUrl);
}

const { commentBocBytes } = await loadPayloadModule();

function referenceHex(comment) {
  return beginCell().storeUint(0, 32).storeStringTail(comment).endCell().toBoc().toString('hex');
}

test('payload matches @ton/core for plain payment references', () => {
  for (const comment of ['fg_7f3a9c', 'hello', 'TON payment 123', 'fv_01JABCDEF']) {
    assert.equal(Buffer.from(commentBocBytes(comment)).toString('hex'), referenceHex(comment), comment);
  }
});

test('payload matches @ton/core for multibyte text', () => {
  for (const comment of ['付款 fg_123', '🎉 emoji', 'ñandú']) {
    assert.equal(Buffer.from(commentBocBytes(comment)).toString('hex'), referenceHex(comment), comment);
  }
});

test('an empty comment still produces a valid BOC', () => {
  assert.equal(Buffer.from(commentBocBytes('')).toString('hex'), referenceHex(''));
});

test('the payload carries its own CRC so a wallet cannot reject it', () => {
  const hex = Buffer.from(commentBocBytes('fg_abc')).toString('hex');
  assert.ok(hex.startsWith('b5ee9c72'), 'BOC magic');
  assert.equal(hex.slice(8, 10), '41', 'no index, crc32c present, one root');
});

test('an oversized comment is refused instead of silently truncated', () => {
  assert.throws(() => commentBocBytes('x'.repeat(121)), /too long/);
  assert.doesNotThrow(() => commentBocBytes('x'.repeat(120)));
});

test('the source no longer imports @ton/core, which needs Node Buffer', () => {
  const source = readFileSync(sourcePath, 'utf8');
  const wallet = readFileSync(path.join(here, '..', 'src', 'modules', 'wallet', 'WalletConnectModule.tsx'), 'utf8');
  assert.ok(!/^\s*import .*@ton\/core/m.test(source), 'comment payload must not import @ton/core');
  assert.ok(!/^\s*import .*@ton\/core/m.test(wallet), 'wallet module must not import @ton/core');
});
