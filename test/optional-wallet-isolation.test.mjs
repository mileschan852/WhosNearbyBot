// optional-wallet-isolation.test.mjs — a failing optional module must never
// blank the app.
//
// Regression: the wallet chunk used to throw "Buffer is not defined" while
// React was parsing it ~1.8s after the grid rendered. With no error boundary in
// the tree, React unmounted everything, so the app flashed the grid once and
// then showed a blank page. These checks keep the guard in place.

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const appSource = readFileSync(path.join(here, '..', 'src', 'App.tsx'), 'utf8');
const boundaryPath = path.join(here, '..', 'src', 'components', 'ErrorBoundary.tsx');

test('the app imports and uses an error boundary', () => {
  assert.match(appSource, /import ErrorBoundary from '\.\/components\/ErrorBoundary\.tsx'/, 'boundary imported');
  assert.match(appSource, /<ErrorBoundary/, 'boundary rendered');
});

test('the lazily loaded wallet module is wrapped in the boundary', () => {
  const open = appSource.indexOf('<ErrorBoundary');
  const wallet = appSource.indexOf('<WalletConnectModule', open);
  const close = appSource.indexOf('</ErrorBoundary>', open);
  assert.ok(open > 0 && wallet > open && close > wallet, 'WalletConnectModule sits inside ErrorBoundary');
});

test('the boundary is a real class component that swallows render failures', () => {
  const boundary = readFileSync(boundaryPath, 'utf8');
  assert.match(boundary, /getDerivedStateFromError/, 'derives failed state');
  assert.match(boundary, /componentDidCatch/, 'reports the failure');
  assert.match(boundary, /if \(this\.state\.failed\)/, 'renders the fallback instead of throwing');
});

test('a wallet failure is contained and made retryable', () => {
  assert.match(appSource, /setWalletModuleFailed\(true\)/, 'failure recorded');
  assert.match(appSource, /walletModuleFailed\) return/, 'no automatic reload loop after a failure');
  assert.match(appSource, /if \(walletModuleFailed\) setWalletModuleFailed\(false\)/, 'tapping Wallet retries');
  assert.match(appSource, /key=\{walletModuleFailed \? 'wallet-retry' : 'wallet'\}/, 'boundary remounts on retry');
});

test('the grid render path has no unguarded lazy wallet import', () => {
  // The wallet must stay a lazy chunk; importing it eagerly would put the
  // failure back on the critical path.
  assert.ok(
    !/^import .*from '\.\/modules\/wallet\/WalletConnectModule'/m.test(appSource),
    'wallet stays lazy',
  );
  assert.match(appSource, /lazy\(\(\) =>\s*\n?\s*import\('\.\/modules\/wallet\/WalletConnectModule'\)/, 'lazy import kept');
});
