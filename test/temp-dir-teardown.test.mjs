// Chromium seeds and keeps writing its profile directory for a moment after the
// process exits. CI caught the resulting race as
//   ENOTEMPTY: directory not empty, rmdir '.../chromium-profile/Default'
// which failed a browser test whose assertions had all passed. Every suite that
// tears a profile down must go through this one helper so the retry lives in a
// single place.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeTempDir } from './helpers/temp-dir.mjs';

const appRoot = fileURLToPath(new URL('../', import.meta.url));

test('the shared temp-dir helper removes a populated profile directory', async () => {
  const directory = path.join(appRoot, '.tmp-remove-test');
  await mkdir(path.join(directory, 'chromium-profile', 'Default'), { recursive: true });
  await writeFile(path.join(directory, 'chromium-profile', 'Default', 'Preferences'), '{}');

  await removeTempDir(directory);
  await assert.rejects(stat(directory), 'the directory must be gone, not just empty.');
});

test('the shared temp-dir helper tolerates a directory that is already missing', async () => {
  await removeTempDir(path.join(appRoot, '.tmp-remove-test-never-created'));
});

test('every browser suite tears its profile down through the retrying helper', async () => {
  const suites = [
    'test/map-view-switch.browser.test.mjs',
    'test/analytics-renewal-dedup.browser.test.mjs',
    'test/profile-preference-interaction.browser.test.mjs',
    'test/paid-access-reopen.browser.test.mjs',
  ];
  for (const suite of suites) {
    const source = await readFile(path.join(appRoot, suite), 'utf8');
    assert.match(
      source,
      /\bawait removeTempDir\(tempDir\);/,
      `${suite} must remove its Chromium profile through removeTempDir.`,
    );
    assert.doesNotMatch(
      source,
      /\brm\(tempDir,/,
      `${suite} must not call rm() directly on a Chromium profile.`,
    );
  }
});
