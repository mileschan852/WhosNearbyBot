import assert from 'node:assert/strict';
import test from 'node:test';

import { matchesHeightFilter, parseHeightCm } from '../src/utils/height-filter.js';

test('height parser reads the picker format in centimetres, not metres', () => {
  assert.equal(parseHeightCm('170cm (5ft 7in)'), 170);
  assert.equal(parseHeightCm('152cm (5ft 0in)'), 152);
  assert.equal(parseHeightCm('180 cm'), 180);
});

test('height parser accepts metres, bare centimetres, and imperial', () => {
  assert.equal(parseHeightCm('1.75m'), 175);
  assert.equal(parseHeightCm('1.75 m'), 175);
  assert.equal(parseHeightCm('170'), 170);
  assert.equal(parseHeightCm('1.4'), 140);
  assert.equal(parseHeightCm('5ft 7in'), 170);
  assert.equal(parseHeightCm("5' 7\""), 170);
});

test('height parser rejects empty, garbage, and impossible values', () => {
  assert.equal(parseHeightCm(''), null);
  assert.equal(parseHeightCm(null), null);
  assert.equal(parseHeightCm(undefined), null);
  assert.equal(parseHeightCm('tall'), null);
  assert.equal(parseHeightCm('0'), null);
  assert.equal(parseHeightCm('900cm'), null);
});

test('the enabled height filter compares in one unit and no longer hides every profile', () => {
  // Regression: the filter stayed in centimetres while the parser returned
  // metres, so "1.7 < 140" rejected every profile with a real height.
  assert.equal(matchesHeightFilter('170cm (5ft 7in)', 140, 200), true);
  assert.equal(matchesHeightFilter('170cm (5ft 7in)', 140, 169), false);
  assert.equal(matchesHeightFilter('170cm (5ft 7in)', 171, 200), false);
  assert.equal(matchesHeightFilter('150cm (4ft 11in)', 140, 160), true);
});

test('the filter bounds are inclusive and unparseable heights never match', () => {
  assert.equal(matchesHeightFilter('180 cm', 140, 180), true);
  assert.equal(matchesHeightFilter('140 cm', 140, 180), true);
  assert.equal(matchesHeightFilter('', 140, 200), false);
  assert.equal(matchesHeightFilter(null, 140, 200), false);
  assert.equal(matchesHeightFilter('unknown', 140, 200), false);
});
