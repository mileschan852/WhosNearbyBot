// Regression guards for the start-up path: the runtime config must be requested
// once, from a promise index.html already started, and the shell must not pay
// for blocking script tags or a duplicate icon file.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const appRoot = fileURLToPath(new URL('../', import.meta.url));
const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), 'utf8');

test('index.html starts the config request during parsing and defers the Telegram SDK', async () => {
  const html = await read('index.html');

  const preload = html.indexOf("window.__WHOSNEARBY_CONFIG_PROMISE__ = fetch('./config.json'");
  const moduleTag = html.indexOf('src="./src/main.tsx"');
  assert.ok(preload > 0, 'index.html must start the config request inline.');
  assert.ok(moduleTag > preload, 'The config request must start before the app module tag.');

  const sdkTag = html.match(/<script\b[^>]*telegram-web-app\.js[^>]*>/i);
  assert.ok(sdkTag, 'index.html must still load the Telegram Web App SDK.');
  assert.match(sdkTag[0], /\bdefer\b/, 'The Telegram SDK must not block first paint.');
  assert.doesNotMatch(sdkTag[0], /\basync\b/, 'The SDK must keep document order with the app module.');

  assert.match(
    html,
    /<link\b[^>]*rel=["']icon["'][^>]*href=["']\.\/favicon\.png["']/i,
    'index.html must declare its icon so browsers stop probing /favicon.ico.',
  );
});

test('the preloaded config promise is consumed once, and a reload falls back to fetch', async () => {
  const source = await read('src/config/entries.ts');
  assert.match(source, /delete scope\.__WHOSNEARBY_CONFIG_PROMISE__/, 'The preloaded promise must be single-use.');
  assert.match(source, /preloaded\s*\n?\s*\?\s*await preloaded/, 'A preloaded promise must be awaited when present.');
  assert.doesNotMatch(
    source,
    /cache:\s*'no-store'/,
    'config.json is static; forcing a fresh round trip blocks first mount for no reason.',
  );
});

test('the shell ships one icon file, not three identical copies', async () => {
  const favicon = await stat(`${appRoot}public/favicon.png`);
  assert.ok(favicon.size < 200_000, `favicon.png must stay small, got ${favicon.size} bytes.`);

  for (const removed of ['public/favicon.svg', 'public/icons.svg']) {
    await assert.rejects(stat(`${appRoot}${removed}`), `${removed} was an unreferenced 808 kB duplicate.`);
  }

  const manifest = JSON.parse(await read('public/tonconnect-manifest.json'));
  assert.match(manifest.iconUrl, /\/favicon\.png$/, 'The TON Connect manifest must point at the surviving icon.');
});

test('unreferenced pages that imported an uninstalled dependency are gone', async () => {
  const packageJson = JSON.parse(await read('package.json'));
  assert.equal(
    packageJson.dependencies['styled-components'],
    undefined,
    'styled-components was never installed; nothing may depend on it.',
  );
  for (const page of ['src/pages/MintPage.tsx', 'src/pages/MapPage.tsx']) {
    await assert.rejects(stat(`${appRoot}${page}`), `${page} is imported by nothing and must not linger.`);
  }
});
