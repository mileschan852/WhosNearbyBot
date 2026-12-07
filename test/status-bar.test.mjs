// The thin status bar under the header. These drive the real helpers and the
// real component, so a change in the shipped code fails the test rather than
// quietly diverging from a copy.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';

const helperSource = readFileSync(new URL('../src/utils/status-bar.ts', import.meta.url), 'utf8');
const componentSource = readFileSync(
  new URL('../src/modules/status-bar/StatusBarModule.tsx', import.meta.url),
  'utf8',
);
const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

function loadHelpers() {
  const module = { exports: {} };
  const transpiled = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const context = vm.createContext({ module, exports: module.exports, console });
  vm.runInContext(transpiled, context);
  return module.exports;
}

const helpers = loadHelpers();

test('a spent-Stars total is shown as a grouped whole number', () => {
  assert.equal(helpers.formatStarsSpent(0), '0');
  assert.equal(helpers.formatStarsSpent(undefined), '0');
  assert.equal(helpers.formatStarsSpent(-5), '0');
  assert.equal(helpers.formatStarsSpent(7), '7');
  assert.equal(helpers.formatStarsSpent(1240), '1,240');
});

test('a wallet balance is Gram rounded to two decimals', () => {
  assert.equal(helpers.formatGramBalance(1_593_484_620_284_606), '1593484.62');
  assert.equal(helpers.formatGramBalance(1_000_000_000), '1.00');
  assert.equal(helpers.formatGramBalance(0), '0.00');
  assert.equal(helpers.formatGramBalance(null), null);
  assert.equal(helpers.formatGramBalance(-1), null);
  assert.equal(helpers.formatGramBalance('abc'), null);
});

test('a TonAPI account response yields the nanoton balance, and garbage yields null', () => {
  assert.equal(helpers.readTonapiBalance({ balance: '1593484620284606' }), 1593484620284606);
  assert.equal(helpers.readTonapiBalance({ balance: 500 }), 500);
  assert.equal(helpers.readTonapiBalance({ balance: '-1' }), null);
  assert.equal(helpers.readTonapiBalance({ balance: 'nope' }), null);
  assert.equal(helpers.readTonapiBalance({}), null);
  assert.equal(helpers.readTonapiBalance(null), null);
});

test('the tier badge names what the account can do, and admin reads as VIP', () => {
  const base = {
    isAdmin: false,
    isVip: false,
    temporaryVipActive: false,
    globalVipActive: false,
    paidUnlocked: false,
    filterSubscriptionActive: false,
  };
  assert.equal(helpers.resolveStatusTier(base), 'free');
  assert.equal(helpers.resolveStatusTier({ ...base, isAdmin: true }), 'vip');
  assert.equal(helpers.resolveStatusTier({ ...base, isVip: true }), 'vip');
  assert.equal(helpers.resolveStatusTier({ ...base, temporaryVipActive: true }), 'vip');
  assert.equal(helpers.resolveStatusTier({ ...base, globalVipActive: true }), 'vip');
  assert.equal(helpers.resolveStatusTier({ ...base, paidUnlocked: true }), 'unlocked');
  assert.equal(helpers.resolveStatusTier({ ...base, filterSubscriptionActive: true }), 'unlocked');
});

function loadComponent(helpersExports) {
  const module = { exports: {} };
  const require = createRequire(import.meta.url);
  const transpiled = ts.transpileModule(componentSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const context = vm.createContext({
    module,
    exports: module.exports,
    require: (id) => {
      if (id.endsWith('utils/status-bar.js')) return helpersExports;
      return require(id);
    },
    console,
  });
  vm.runInContext(transpiled, context);
  return module.exports.default;
}

const COPY = {
  stars: 'Stars spent',
  tickets: 'Tickets',
  gram: 'Gram',
  noWallet: '—',
  tierVip: 'VIP',
  tierUnlocked: 'Unlocked',
  tierFree: 'Free',
  starsHint: 'Total Telegram Stars you have paid in this app',
};

test('the bar renders all three counters and the tier on one line', () => {
  const StatusBar = loadComponent(helpers);
  const html = renderToStaticMarkup(
    createElement(StatusBar, {
      starsSpent: 1240,
      tickets: 3,
      gramBalance: '12.34',
      tier: 'vip',
      copy: COPY,
    }),
  );
  assert.match(html, /data-testid="status-bar"/);
  assert.match(html, /1,240/, 'Stars are grouped');
  assert.match(html, />3</, 'the ticket count is shown');
  assert.match(html, /12\.34/, 'the Gram balance keeps two decimals');
  assert.match(html, />VIP</, 'admin reads as VIP');
  assert.match(html, /Total Telegram Stars you have paid in this app/, 'the Stars tooltip says what it means');
  assert.doesNotMatch(html, /<button/, 'the bar is read-only');
});

test('without a wallet the Gram tile shows a dash, not a zero balance', () => {
  const StatusBar = loadComponent(helpers);
  const html = renderToStaticMarkup(
    createElement(StatusBar, {
      starsSpent: 0,
      tickets: 0,
      gramBalance: null,
      tier: 'free',
      copy: COPY,
    }),
  );
  assert.match(html, /—/);
  assert.doesNotMatch(html, /0\.00/);
  assert.match(html, />Free</);
});

test('the app mounts the bar directly under the header and feeds it live state', () => {
  const headerEnd = appSource.indexOf('</header>');
  const barUse = appSource.indexOf('<StatusBarModule');
  assert.ok(headerEnd > 0 && barUse > headerEnd, 'the bar sits after the header');
  assert.ok(
    barUse - headerEnd < 400,
    'the bar is the first thing under the header, not somewhere down the page',
  );
  assert.match(appSource.slice(barUse, barUse + 400), /tickets=\{spinState\?\.chances/);
  assert.match(appSource.slice(barUse, barUse + 400), /starsSpent=\{spinState\?\.starsSpent/);
  assert.match(appSource.slice(barUse, barUse + 400), /gramBalance=\{walletGramBalance\}/);
});
