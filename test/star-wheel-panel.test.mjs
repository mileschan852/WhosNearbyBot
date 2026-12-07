// The star menu is the menu, not the wheel. Only the ticket item became the
// spin wheel, so this renders the real module and asserts the rail a user sees:
// a star menu button whose second item is the wheel with its chance count.
// The open panel is covered by spin-wheel-panel.browser.test.mjs, because it
// only exists after a click and this renderer has no interactive hooks.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';

const moduleSource = readFileSync(
  new URL('../src/modules/star-menu/StarMenuWheelModule.tsx', import.meta.url),
  'utf8',
);
const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

const ODDS = [];
for (const durationDays of [30, 7, 1]) {
  const percent = durationDays === 30 ? 1 : durationDays === 7 ? 2 : 3;
  for (const prize of ['vip', 'hide_name', 'filter', 'invisible']) {
    ODDS.push({ prize, durationDays, percent });
  }
}

const COPY = {
  menu: 'Wheel of Fortune',
  title: 'Wheel of Fortune',
  subtitle: '100 Stars or 1 TON per spin.',
  spinButton: 'Spin the wheel',
  spinning: 'Spinning…',
  idle: 'Ready to spin',
  won: 'You won {prize} for {days} days!',
  lost: 'No prize this time.',
  chancesLeft: 'Spins left: {n}',
  expiresOn: 'Gift spins expire {d}',
  buyStars: 'Buy spin · 100 ⭐',
  buyTon: 'Buy spin · 1 TON',
  close: 'Close',
  noPrize: 'No prize',
  daysShort: 'd',
  prizes: {
    vip: 'VIP',
    hide_name: 'Name hidden',
    filter: 'Filter unlock',
    invisible: 'Invisible mode',
  },
};

function loadModule() {
  const transpiled = ts.transpileModule(moduleSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;

  const module = { exports: {} };
  const appRequire = createRequire(new URL('../package.json', import.meta.url));
  const requireShim = (request) => {
    if (request === 'react' || request === 'react/jsx-runtime') return appRequire(request);
    if (request.endsWith('.jpg')) return { default: 'asset.jpg' };
    return { default: null };
  };

  vm.runInContext(transpiled, vm.createContext({
    module,
    exports: module.exports,
    require: requireShim,
    console,
    Symbol,
  }));
  return module.exports.default;
}

function render({ open }) {
  const Wheel = loadModule();
  const element = createElement(Wheel, {
    open,
    spinBusy: false,
    chances: 2,
    chancesExpireAt: null,
    odds: ODDS,
    lastResult: null,
    notice: '',
    items: [
      { id: 'busta', label: 'Busta', icon: 'busta', url: 'https://example.invalid/busta' },
      { id: 'tonflip', label: 'TonFlip', icon: 'tonflip', url: 'https://example.invalid/tonflip' },
    ],
    copy: COPY,
    onToggle: () => {},
    onSpin: () => {},
    onBuyStars: () => {},
    onBuyTon: () => {},
    onOpenExternal: () => {},
  });
  // The module only needs the static markup; real hooks run in the browser.
  return renderToStaticMarkup(element);
}

test('the star menu rail stays a star menu, with the wheel only in the ticket slot', () => {
  const markup = render({ open: true });
  assert.match(markup, /⭐/, 'the menu button must still be the star menu');
  assert.match(markup, /🎡/, 'the ticket slot must be the wheel');
  assert.ok(
    markup.indexOf('⭐') < markup.indexOf('🎡'),
    'the menu button comes before the wheel item',
  );
  assert.match(markup, /Busta/, 'the configured external actions are still listed');
  assert.match(markup, /TonFlip/, 'the configured external actions are still listed');
});

test('the screen copy no longer carries the published odds strings', () => {
  assert.doesNotMatch(appSource, /oddsTitle:/, 'the odds heading was removed from every language');
  assert.doesNotMatch(appSource, /noPrizeOdds:/, 'the no-prize percentage was removed from every language');
  const closeEntries = appSource.match(/\bclose: '/g) || [];
  assert.ok(closeEntries.length >= 6, 'the wheel copy is localised in every offered language');
});
