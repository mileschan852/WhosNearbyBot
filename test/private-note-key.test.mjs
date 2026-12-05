import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PRIVATE_NOTE_PREFIX,
  buildPrivateNoteKey,
  parsePrivateNoteTargetId,
} from '../src/utils/private-note-key.js';

test('a private note key round-trips Telegram ids that contain underscores', () => {
  // Regression: keys were parsed with split('_').slice(1).join('_'), which
  // returned '6942431919_tg_999' for target 'tg_999' and never matched.
  const key = buildPrivateNoteKey('tg_6942431919', 'tg_999');
  assert.equal(key, `${PRIVATE_NOTE_PREFIX}tg_6942431919_tg_999`);
  assert.equal(parsePrivateNoteTargetId(key, 'tg_6942431919'), 'tg_999');
});

test('the viewer id is stripped as a whole, so a target prefix cannot be confused for it', () => {
  const key = buildPrivateNoteKey('tg_1', 'tg_2');
  assert.equal(parsePrivateNoteTargetId(key, 'tg_1'), 'tg_2');
  assert.equal(parsePrivateNoteTargetId(key, 'tg_11'), null);
});

test('notes written by another viewer are never attributed to this one', () => {
  const key = buildPrivateNoteKey('tg_6942431919', 'tg_999');
  assert.equal(parsePrivateNoteTargetId(key, 'tg_111'), null);
});

test('unrelated or malformed keys yield no target', () => {
  assert.equal(parsePrivateNoteTargetId('whos_nearby_filter_prefs:tg_1', 'tg_1'), null);
  assert.equal(parsePrivateNoteTargetId(`${PRIVATE_NOTE_PREFIX}tg_1`, 'tg_1'), null);
  assert.equal(parsePrivateNoteTargetId('', 'tg_1'), null);
  assert.equal(parsePrivateNoteTargetId(null, 'tg_1'), null);
  assert.equal(parsePrivateNoteTargetId(buildPrivateNoteKey('tg_1', 'tg_2'), ''), null);
});

test('a missing viewer or target never produces a key', () => {
  assert.equal(buildPrivateNoteKey('', 'tg_2'), null);
  assert.equal(buildPrivateNoteKey('tg_1', ''), null);
  assert.equal(buildPrivateNoteKey(null, 'tg_2'), null);
});
