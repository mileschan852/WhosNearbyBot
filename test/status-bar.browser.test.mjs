// Browser coverage for the status bar and the scoped spin-gift dialog.
//
// The bar only exists inside the real app, and the gift dialog only after an
// admin taps the menu item, so both are driven here in a real Chromium against
// a mocked Worker. The assertions are about what a user sees and what the app
// actually posts to /api/admin/spins.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createCdpWebSocket } from './helpers/cdp-websocket.mjs';
import { removeTempDir } from './helpers/temp-dir.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(testDir, '..');
const chromiumBinary = process.env.CHROMIUM_PATH || 'chromium';
const browserAvailable = spawnSync(chromiumBinary, ['--version'], { stdio: 'ignore' }).status === 0;

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

async function waitForHttp(url, child, logs, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${label} exited early.\n${logs.join('')}`);
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${label}.\n${logs.join('')}`);
}

// An admin (the owner username is always admin in the Worker) with a paid
// history and two spins, plus a wallet balance the bar can read.
function statusBootstrap() {
  return `(() => {
    const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
      status, headers: { 'content-type': 'application/json' },
    });
    const profile = {
      id: 'tg_112233', name: 'Status Admin', username: 'mileschan852', avatar: '',
      lat: 22.3193, lng: 114.1694, dob: '1990-01-01', gender: 'man', seeking: 'women',
      height: '170', weight: '70', role_pref: 'Versatile', safety_pref: 'Safe',
      playstyle_pref: 'Clean', how_many_pref: 'DoesntMatter', where_pref: null,
      non_man_mode: 'Meet up', is_underage: false, hide_age: false, hide_age_expiry: null,
      grid_visible: true, invisible_expiry: null, map_visible: false, vip_expiry: null,
      filter_sub_expiry: null, edit_profile_pass: false, edit_profile_expiry: null,
    };
    const odds = [];
    for (const durationDays of [30, 7, 1]) {
      const percent = durationDays === 30 ? 1 : durationDays === 7 ? 2 : 3;
      for (const prize of ['vip', 'hide_name', 'filter', 'invisible']) {
        odds.push({ prize, durationDays, percent });
      }
    }
    window.__statusCalls = [];
    window.Telegram = {
      WebApp: {
        initData: 'query_id=browser-test&auth_date=1791676800&hash=browser-test',
        initDataUnsafe: {
          user: { id: 112233, first_name: 'Status Admin', username: 'mileschan852', language_code: 'en' },
        },
        ready() {}, expand() {}, showAlert() {},
        openInvoice() { throw new Error('This test must not open an invoice.'); },
      },
    };
    try {
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: {
          getCurrentPosition(success) {
            queueMicrotask(() => success({ coords: { latitude: 22.3193, longitude: 114.1694, accuracy: 10 } }));
          },
        },
      });
    } catch {}

    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.origin === location.origin) return originalFetch(input, init);
      let body = {};
      try { body = JSON.parse(init.body || '{}'); } catch {}
      if (url.pathname.endsWith('/tonconnect-manifest.json')) {
        return json({ url: 'https://example.invalid', name: 'test', iconUrl: 'https://example.invalid/i.png' });
      }
      window.__statusCalls.push({ path: url.pathname, body });
      switch (url.pathname) {
        case '/api/auth':
          return json({ profile, role: 'admin', bot: 'botB', globalVipUntil: 0, telegramPremium: false });
        case '/api/access-recovery/recover':
          return json({ pending: null });
        case '/api/access-recovery/save':
        case '/api/access-recovery/clear':
          return json({ ok: true });
        case '/api/known/review/pending':
          return json({ pending: null, requests: [] });
        case '/api/rewards/pending':
          return json({ notices: [], raffleAwards: [] });
        case '/api/profile':
          return json({ updated: true, profile: { ...profile, ...(body.profile || {}) } });
        case '/api/profile/check':
          return json({ profile });
        case '/api/nearby':
          return json([]);
        case '/api/spin/state':
          return json({
            chances: 2, chancesExpireAt: null, starsSpent: 1240, odds,
            starsPrice: 100, tonAmount: 1,
            canSpin: true, canPurchase: true, usernameRequired: false, recentWins: [],
          });
        case '/api/admin/spins':
          return json({
            ok: true, credited: 10, chances: Number(body.chances), expiresAt: null,
            audience: body.audience || 'all', window: body.window || 'all',
            announcementDelivery: 'app+chat',
          });
        case '/api/messages/feed':
          return json({ starsPrice: 0, messages: [] });
        default:
          return json({ error: 'unmocked endpoint' }, 404);
      }
    };
  })();`;
}

class CdpPage {
  constructor(url) {
    this.socket = createCdpWebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
    this.socket.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
  }

  ready() {
    return new Promise((resolve, reject) => {
      this.socket.addEventListener('open', () => resolve(), { once: true });
      this.socket.addEventListener('error', () => reject(new Error('Could not connect to Chromium.')), { once: true });
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Chromium command timed out: ${method}`));
      }, 15_000);
      this.pending.set(id, { resolve, reject, timeout });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const response = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true,
    });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    }
    return response.result?.value;
  }

  close() { this.socket.close(); }
}

async function waitForPageValue(page, expression, predicate, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let latest;
  while (Date.now() < deadline) {
    try {
      latest = await page.evaluate(expression);
      if (predicate(latest)) return latest;
    } catch {}
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${label}. Latest state: ${JSON.stringify(latest)}`);
}

test('the status bar shows Stars, tickets, Gram and the tier under the header', {
  skip: browserAvailable ? false : 'requires the installed Chromium browser',
  timeout: 180_000,
}, async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'status-bar-'));
  const vitePort = await getFreePort();
  const cdpPort = await getFreePort();
  const viteLogs = [];
  const browserLogs = [];
  const vite = spawn(path.join(appRoot, 'node_modules/.bin/vite'), [
    '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort',
  ], { cwd: appRoot, stdio: ['ignore', 'ignore', 'pipe'] });
  vite.stderr.on('data', (chunk) => viteLogs.push(String(chunk)));
  const browserEnvironment = { ...process.env };
  delete browserEnvironment.DBUS_SESSION_BUS_ADDRESS;
  const browser = spawn(chromiumBinary, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--remote-allow-origins=*',
    '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${path.join(tempDir, 'chromium-profile')}`, 'about:blank',
  ], { cwd: appRoot, stdio: ['ignore', 'ignore', 'pipe'], env: browserEnvironment });
  browser.stderr.on('data', (chunk) => browserLogs.push(String(chunk)));

  let page;
  try {
    const viteBase = `http://127.0.0.1:${vitePort}`;
    const cdpBase = `http://127.0.0.1:${cdpPort}`;
    await waitForHttp(`${viteBase}/config.json`, vite, viteLogs, 'Vite');
    await waitForHttp(`${cdpBase}/json/version`, browser, browserLogs, 'Chromium', 30_000);

    const targetResponse = await fetch(`${cdpBase}/json/new?about%3Ablank`, { method: 'PUT' });
    assert.ok(targetResponse.ok, 'Chromium must create a page');
    const target = await targetResponse.json();
    page = new CdpPage(target.webSocketDebuggerUrl);
    await page.ready();
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 402, height: 874, deviceScaleFactor: 1, mobile: true,
    });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: statusBootstrap() });
    await page.send('Page.navigate', { url: `${viteBase}/test/fixtures/paid-access-reopen.browser.html` });

    const bar = await waitForPageValue(page, `(() => {
      const bar = document.querySelector('[data-testid="status-bar"]');
      if (!bar) return null;
      const header = document.querySelector('header');
      const barBox = bar.getBoundingClientRect();
      const headerBox = header?.getBoundingClientRect();
      return {
        text: bar.innerText,
        top: barBox.top,
        height: barBox.height,
        headerBottom: headerBox ? headerBox.bottom : null,
        buttons: bar.querySelectorAll('button').length,
        tier: bar.querySelector('[data-testid="status-tier"]')?.textContent?.trim() || '',
      };
    })()`, (value) => value !== null && value.text.includes('1,240'), 'the status bar with its live counters');

    assert.ok(bar.text.includes('Stars spent'), 'the Stars tile is labelled');
    assert.ok(bar.text.includes('1,240'), 'the Stars total is grouped whole Stars');
    assert.ok(bar.text.includes('Tickets'), 'the ticket tile is labelled');
    assert.ok(/\b2\b/.test(bar.text), 'the ticket count is the live spin balance');
    assert.ok(bar.text.includes('Gram'), 'the Gram tile is labelled');
    assert.equal(bar.tier, 'VIP', 'an admin reads as VIP');
    assert.equal(bar.buttons, 0, 'the bar is read-only, with no buttons');
    assert.ok(
      Math.abs(bar.top - bar.headerBottom) < 1.5,
      `the bar sits directly under the header (bar top ${bar.top}, header bottom ${bar.headerBottom})`,
    );
    assert.ok(bar.height <= 32, `the bar is thin (${bar.height}px)`);

    const screenshot = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(tempDir, 'status-bar.png'), Buffer.from(screenshot.data, 'base64'));
  } finally {
    try { page?.close(); } catch {}
    vite.kill('SIGKILL');
    browser.kill('SIGKILL');
    await removeTempDir(tempDir);
  }
});

test('the gift dialog sends the chosen audience, window and duration', {
  skip: browserAvailable ? false : 'requires the installed Chromium browser',
  timeout: 180_000,
}, async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'gift-dialog-'));
  const vitePort = await getFreePort();
  const cdpPort = await getFreePort();
  const viteLogs = [];
  const browserLogs = [];
  const vite = spawn(path.join(appRoot, 'node_modules/.bin/vite'), [
    '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort',
  ], { cwd: appRoot, stdio: ['ignore', 'ignore', 'pipe'] });
  vite.stderr.on('data', (chunk) => viteLogs.push(String(chunk)));
  const browserEnvironment = { ...process.env };
  delete browserEnvironment.DBUS_SESSION_BUS_ADDRESS;
  const browser = spawn(chromiumBinary, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--remote-allow-origins=*',
    '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${path.join(tempDir, 'chromium-profile')}`, 'about:blank',
  ], { cwd: appRoot, stdio: ['ignore', 'ignore', 'pipe'], env: browserEnvironment });
  browser.stderr.on('data', (chunk) => browserLogs.push(String(chunk)));

  let page;
  try {
    const viteBase = `http://127.0.0.1:${vitePort}`;
    const cdpBase = `http://127.0.0.1:${cdpPort}`;
    await waitForHttp(`${viteBase}/config.json`, vite, viteLogs, 'Vite');
    await waitForHttp(`${cdpBase}/json/version`, browser, browserLogs, 'Chromium', 30_000);

    const targetResponse = await fetch(`${cdpBase}/json/new?about%3Ablank`, { method: 'PUT' });
    assert.ok(targetResponse.ok, 'Chromium must create a page');
    const target = await targetResponse.json();
    page = new CdpPage(target.webSocketDebuggerUrl);
    await page.ready();
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 402, height: 874, deviceScaleFactor: 1, mobile: true,
    });
    // The dialog reports completion through window.alert; capture it instead of
    // blocking the page.
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: statusBootstrap() });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      window.__alerts = [];
      window.alert = (value) => window.__alerts.push(String(value));
    })();` });
    await page.send('Page.navigate', { url: `${viteBase}/test/fixtures/paid-access-reopen.browser.html` });

    // Open the admin menu. It lives on the star-menu rail's admin entry.
    await waitForPageValue(
      page,
      `Boolean(document.querySelector('[data-testid="status-bar"]'))`,
      (value) => value === true,
      'the app to finish loading',
    );
    // The admin menu lives on your own profile card, so open Map (your own pin
    // is drawn there for you alone), tap that pin, then tap the gear.
    await page.evaluate(`(() => {
      const map = [...document.querySelectorAll('button')]
        .find((button) => button.getAttribute('aria-label') === 'Map');
      map.click();
    })()`);
    await waitForPageValue(
      page,
      `document.querySelectorAll('.leaflet-marker-icon').length`,
      (value) => Number(value) > 0,
      'the self pin on the map',
    );
    await page.evaluate(`document.querySelector('.leaflet-marker-icon').click()`);
    const opened = await waitForPageValue(page, `(() => {
      const adminButton = [...document.querySelectorAll('button')]
        .find((button) => button.getAttribute('aria-label') === 'Admin Menu');
      if (!adminButton) return null;
      adminButton.click();
      return { found: true };
    })()`, (value) => value !== null, 'the admin gear on the self card');
    assert.ok(opened.found, 'the admin menu button must exist on your own card');

    await page.evaluate(`document.querySelector('[data-testid="admin-gift-spins-all"]').click()`);
    const dialog = await waitForPageValue(page, `(() => {
      const dialog = document.querySelector('[data-testid="gift-spin-dialog"]');
      if (!dialog) return null;
      const selects = [...dialog.querySelectorAll('select')].map((select) => ({
        testId: select.getAttribute('data-testid'),
        value: select.value,
        options: [...select.options].map((option) => option.value),
      }));
      return {
        text: dialog.innerText,
        selects,
        amount: dialog.querySelector('[data-testid="gift-spin-amount"]')?.value || '',
      };
    })()`, (value) => value !== null, 'the gift dialog');

    assert.equal(dialog.selects.length, 3, 'audience, login window and expiry are all dropdowns');
    assert.deepEqual(dialog.selects[0].options, ['all', 'first', 'first3', 'first10', 'first20']);
    assert.deepEqual(dialog.selects[1].options, ['all', 'today', '3_days', 'this_week', 'this_month']);
    assert.deepEqual(dialog.selects[2].options, ['none', '1_day', '1_week', '1_month', '1_year']);
    assert.equal(dialog.selects[0].value, 'all', 'the gift defaults to everyone');
    assert.match(dialog.text, /Gift spins/, 'the dialog is titled');

    // Choose the first 10 users who logged in this week, 5 spins, one week.
    await page.evaluate(`(() => {
      const set = (testId, value) => {
        const el = document.querySelector('[data-testid="' + testId + '"]');
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('gift-spin-amount', '5');
      set('gift-spin-audience', 'first10');
      set('gift-spin-window', 'this_week');
      set('gift-spin-duration', '1_week');
    })()`);
    await delay(200);

    await page.evaluate(`document.querySelector('[data-testid="gift-spin-confirm"]').click()`);
    const posted = await waitForPageValue(page, `(() => {
      const call = (window.__statusCalls || []).find((c) => c.path === '/api/admin/spins');
      return call ? call.body : null;
    })()`, (value) => value !== null, 'the gift request');

    assert.equal(posted.chances, 5, 'the number of spins is sent');
    assert.equal(posted.audience, 'first10', 'the audience slice is sent, not just "all"');
    assert.equal(posted.window, 'this_week', 'the login window is sent');
    assert.equal(posted.duration, '1_week', 'the expiry is sent');

    const closed = await page.evaluate(`document.querySelector('[data-testid="gift-spin-dialog"]') === null`);
    assert.equal(closed, true, 'the dialog closes after a successful gift');
    const alerts = await page.evaluate(`window.__alerts || []`);
    assert.ok(alerts.some((text) => /10/.test(text)), `the receipt names how many users were credited: ${JSON.stringify(alerts)}`);

    const screenshot = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(tempDir, 'gift-dialog.png'), Buffer.from(screenshot.data, 'base64'));
  } finally {
    try { page?.close(); } catch {}
    vite.kill('SIGKILL');
    browser.kill('SIGKILL');
    await removeTempDir(tempDir);
  }
});
