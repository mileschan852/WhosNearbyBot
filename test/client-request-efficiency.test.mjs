// Guards for the request-shape performance fixes in the client bundle:
//
//  * fetchUsersData de-duplicates concurrent /api/nearby calls, so the several
//    independent callers (startup, precise location, visibility change, a win)
//    share one round trip instead of firing one each.
//  * the flying-message feed poll runs at 5s, not 2s: the route only returns
//    messages from the last 12 seconds, so a tighter loop re-reads the same rows.
//
// These read the shipped source, the same way startup-shell.test.mjs asserts the
// start-up path, because the behaviour lives inside a 7k-line component where a
// unit harness would be brittle.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), 'utf8');

test('the grid refresh shares one in-flight /api/nearby request', async () => {
  const source = await read('src/App.tsx');
  assert.match(
    source,
    /nearbyRequestRef\s*=\s*useRef<\{ key: string; promise:/,
    'the grid must track the in-flight request so concurrent callers can share it.',
  );
  assert.match(
    source,
    /if \(inFlight && inFlight\.key === requestKey\) return inFlight\.promise;/,
    'a second refresh in the same tick must reuse the pending request.',
  );
  assert.match(
    source,
    /if \(nearbyRequestRef\.current\?\.promise === request\) nearbyRequestRef\.current = null;/,
    'the in-flight slot must be cleared only by the request that filled it.',
  );
});

test('the wheel poll fetches its two independent reads together', async () => {
  const source = await read('src/App.tsx');
  assert.match(
    source,
    /const \[stateResult, rewardsResult\] = await Promise\.allSettled\(\[\s*workerPostRef\.current\('\/api\/spin\/state'\),\s*workerPostRef\.current\('\/api\/rewards\/pending'\),/,
    'spin state and pending rewards must not be awaited in series.',
  );
});

test('the flying-message feed is polled every 5 seconds, not every 2', async () => {
  const source = await read('src/App.tsx');
  const feedPoll = source.match(
    /void pollMessages\(\);[\s\S]{0,400}?\}, (\d+)\);/,
  );
  assert.ok(feedPoll, 'the feed poll interval must be found next to its guard.');
  assert.equal(
    Number(feedPoll[1]),
    5000,
    'the feed window is 12s; polling faster only re-reads the same rows.',
  );
});
