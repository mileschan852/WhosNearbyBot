// The filter preferences are the first thing the grid reads on start-up. A
// corrupted or legacy stored value used to throw straight out of JSON.parse and
// take the whole initialisation with it, so each bad shape is pinned here.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FILTER_PREFERENCES,
  loadFilterPreferences,
} from '../src/utils/filter-preferences-storage.js';

function createStorage(raw) {
  return {
    removed: false,
    getItem() {
      return raw;
    },
    setItem() {},
    removeItem() {
      this.removed = true;
    },
  };
}

const account = 'user-1';

test('a malformed stored value falls back to defaults instead of throwing', () => {
  for (const raw of ['{not json', '[1,2,3]', '"text"', 'null', '42', '']) {
    const storage = createStorage(raw);
    const loaded = loadFilterPreferences(storage, account, true);
    assert.deepEqual(loaded, { ...DEFAULT_FILTER_PREFERENCES }, `raw ${JSON.stringify(raw)} must fall back`);
  }
});

test('a malformed stored value is dropped so it cannot fail again on the next load', () => {
  const storage = createStorage('{not json');
  loadFilterPreferences(storage, account, true);
  assert.equal(storage.removed, true, 'the corrupt key must be removed, not left to throw again');
});

test('a valid stored value still overrides the defaults, key by key', () => {
  const storage = createStorage(JSON.stringify({ ageMin: 25, hideNonMatching: true }));
  const loaded = loadFilterPreferences(storage, account, true);
  assert.equal(loaded.ageMin, 25);
  assert.equal(loaded.hideNonMatching, true);
  assert.equal(loaded.ageMax, DEFAULT_FILTER_PREFERENCES.ageMax, 'untouched keys keep their default');
});

test('without access the stored preferences are cleared, never parsed', () => {
  const storage = createStorage('{not json');
  const loaded = loadFilterPreferences(storage, account, false);
  assert.deepEqual(loaded, { ...DEFAULT_FILTER_PREFERENCES });
  assert.equal(storage.removed, true);
});
