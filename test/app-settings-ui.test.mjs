// Admin Menu → App settings.
//
// The three destinations used to be hardcoded in the app and the Worker. These
// assert that the shipped UI offers a field for each one, that a save posts the
// right name, and that the settings the Worker returns are what the UI renders.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('the admin menu offers one field per editable destination', () => {
  assert.match(source, /data-testid=\{`admin-setting-\$\{name\}`\}/);
  assert.match(source, /data-testid=\{`admin-setting-save-\$\{name\}`\}/);
  for (const field of ['channel_url', 'chat_url', 'notify_channel']) {
    assert.ok(
      new RegExp(`\\['${field}',`).test(source) || source.includes(`'${field}',`),
      `the admin menu renders a row for ${field}`,
    );
  }
  // Each row is one of the three destinations, exactly once.
  for (const field of ['channel_url', 'chat_url', 'notify_channel']) {
    assert.equal(
      (source.match(new RegExp(`\\['${field}', '`, 'g')) || []).length,
      1,
      `${field} appears once in the row list`,
    );
  }
});

test('each save posts one setting to the Worker and never patches several at once', () => {
  assert.match(source, /workerPost\('\/api\/admin\/settings', \{ name, value \}\)/);
  assert.doesNotMatch(source, /\/api\/admin\/settings',\s*\{[^}]*name:\s*\[/);
});

test('the bottom-nav chat button reads the stored destination, not the hardcoded entry', () => {
  assert.match(source, /onChat=\{\(\) => handleOpenExternalApp\(effectiveDestinations\.chatUrl\)\}/);
  assert.doesNotMatch(source, /onChat=\{\(\) => handleOpenExternalApp\(entry\.chatUrl\)\}/);
});

test('the destinations the Worker returns at sign-in become the rendered state', () => {
  assert.match(source, /authResponse\.destinations/);
  assert.match(source, /setAppDestinations\(next\)/);
  // A missing settings lookup must not leave the chat button dead.
  assert.match(source, /const effectiveDestinations = appDestinations \?\? \{/);
});

test('a settings save never closes the admin menu or reloads the app', () => {
  const start = source.indexOf('const handleSaveAppSetting');
  assert.ok(start > 0);
  const body = source.slice(start, source.indexOf('const handleGiftUpdateInfoToAll'));
  assert.doesNotMatch(body, /window\.location/, 'saving does not reload');
  assert.doesNotMatch(body, /setShowAdminMenu\(false\)/, 'saving leaves the menu open');
});
