import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILE_STATUS_OPTIONS,
  isM2MProfile,
  matchesStatusFilter,
  nextStatusFilterValue,
  normalizeProfileStatus,
  profileStatusLabelKey,
} from '../src/utils/profile-status.js';

test('status has exactly the three display options', () => {
  assert.deepEqual([...PROFILE_STATUS_OPTIONS], [
    'Just browsing',
    'Looking to chat/cam online',
    'Looking to meet',
  ]);
});

test('legacy mode values map to status', () => {
  assert.equal(normalizeProfileStatus('Browsing only - You cannot send not receive private message from others'), 'Just browsing');
  assert.equal(normalizeProfileStatus('Online only - You are visible on grid but not on map, map is inaccessible'), 'Looking to chat/cam online');
  assert.equal(normalizeProfileStatus('Meet up - You are visible on grid and map'), 'Looking to meet');
  assert.equal(normalizeProfileStatus('Meet up'), 'Looking to meet');
  assert.equal(normalizeProfileStatus('nonsense'), null);
  assert.equal(normalizeProfileStatus(null), null);
});

test('m2m is man seeking men; status filter matches normalized values', () => {
  assert.equal(isM2MProfile({ gender: 'man', seeking: 'men' }), true);
  assert.equal(isM2MProfile({ gender: 'man', seeking: 'women' }), false);
  assert.equal(isM2MProfile({ gender: 'woman', seeking: 'men' }), false);
  assert.equal(matchesStatusFilter(null, 'Just browsing'), true);
  assert.equal(matchesStatusFilter('Looking to meet', 'Meet up - You are visible on grid and map'), true);
  assert.equal(matchesStatusFilter('Looking to meet', 'Just browsing'), false);
  assert.equal(profileStatusLabelKey('Looking to chat/cam online'), 'lookingChatCam');
  assert.equal(nextStatusFilterValue(null), 'Just browsing');
  assert.equal(nextStatusFilterValue('Looking to meet'), null);
});
