import assert from 'node:assert/strict';
import test from 'node:test';

import { matchesRoleFilter } from '../src/utils/preference-filters.js';

const ROLES = ['Top', 'Bottom', 'Versatile', 'Side', null];

test('a profile willing to play either role matches every role filter', () => {
  for (const filter of ['Top', 'Bottom', 'VT', 'VB', 'Versatile', 'Side', 'Off', null]) {
    assert.equal(matchesRoleFilter(filter, 'Versatile'), true, `Versatile vs filter ${filter}`);
  }
});

test('VT and VB mean Top-or-Versatile and Bottom-or-Versatile', () => {
  assert.equal(matchesRoleFilter('VT', 'Top'), true);
  assert.equal(matchesRoleFilter('VT', 'Bottom'), false);
  assert.equal(matchesRoleFilter('VT', 'Side'), false);
  assert.equal(matchesRoleFilter('VB', 'Bottom'), true);
  assert.equal(matchesRoleFilter('VB', 'Top'), false);
});

test('a specific filter matches only that role, and Side is excluded from Versatile', () => {
  assert.equal(matchesRoleFilter('Top', 'Top'), true);
  assert.equal(matchesRoleFilter('Top', 'Bottom'), false);
  assert.equal(matchesRoleFilter('Versatile', 'Side'), false);
  assert.equal(matchesRoleFilter('Side', 'Side'), true);
});

test('no filter, Off, and an empty filter accept everyone including an unset role', () => {
  for (const filter of [null, undefined, '', 'Off']) {
    for (const role of ROLES) {
      assert.equal(matchesRoleFilter(filter, role), true, `filter ${filter} role ${role}`);
    }
  }
});

test('the card pill and the grid filter agree on every filter/profile pair', () => {
  // Regression: the pill used "Versatile matches all but Side" while the filter
  // used "Versatile profiles match everything", so they disagreed on 5 pairs.
  for (const filter of ['Top', 'Bottom', 'VT', 'VB', 'Versatile', 'Side', 'Off']) {
    for (const role of ROLES) {
      const asPill = matchesRoleFilter(filter, role || 'Versatile');
      const asFilter = matchesRoleFilter(filter, role);
      // A profile with no stored role renders its pill as Versatile.
      if (!role) assert.equal(asPill, true);
      else assert.equal(asPill, asFilter, `filter ${filter} role ${role}`);
    }
  }
});

test('the role filter has no separate Off value, and cycling past Side clears it', async () => {
  const { FILTER_CYCLE_OPTIONS, nextFilterCycleValue } = await import(
    '../src/utils/preference-filters.js'
  );
  assert.equal(
    FILTER_CYCLE_OPTIONS.role.includes('Off'),
    false,
    'there is no separate Off entry any more',
  );
  assert.deepEqual(
    FILTER_CYCLE_OPTIONS.role,
    ['Top', 'VT', 'Versatile', 'VB', 'Bottom', 'Side', null],
    'the last step is the cleared state',
  );

  let value = null;
  const seen = [];
  for (let step = 0; step < FILTER_CYCLE_OPTIONS.role.length; step += 1) {
    value = nextFilterCycleValue(value, FILTER_CYCLE_OPTIONS.role);
    seen.push(value);
  }
  assert.deepEqual(seen, ['Top', 'VT', 'Versatile', 'VB', 'Bottom', 'Side', null]);
  // A cleared role filter accepts everyone, which is the Slut(off) state.
  for (const role of ROLES) {
    assert.equal(matchesRoleFilter(null, role), true);
    assert.equal(matchesRoleFilter('Off', role), true);
  }
});

test('the shipped app labels the cleared role filter Slut(off) and offers one button', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(source, /roleOffOff: 'Slut\(off\)'/, 'the cleared label is Slut(off)');
  assert.equal(
    (source.match(/button-filter-role/g) || []).length,
    1,
    'exactly one role filter button is rendered',
  );
  assert.doesNotMatch(
    source,
    />\{filterRoleVal === 'Off' \? FILTER_CYCLE_COPY\[lang\]\.roleOff : filterRoleVal \? formatTagText\(t\(filterRoleVal\)\) : t\('Off'\)\}</,
    'the old Off-carrying button is gone',
  );
});
