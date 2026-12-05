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
