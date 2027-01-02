// Browser coverage for the status bar and the scoped spin-gift dialog.
//
// The bar only exists inside the real app, and the gift dialog only after an
// admin taps the menu item, so both are driven here in a real Chromium against
// a mocked Worker. The assertions are about what a user sees and what the app
// actually posts to /api/admin/gifts.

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
      non_man_mode: 'Looking to meet', is_underage: false, hide_age: false, hide_age_expiry: null,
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
          return json({ notices: [] });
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
        case '/api/admin/gifts':
          return json(body.action === 'list' ? { ok: true, events: [], campaigns: [] } : { ok: true, campaign: { id: 'test' } });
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

test('the status bar shows tickets, online users, Gram and the tier under the header', {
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
    })()`, (value) => value !== null && value.text.includes('Online') && /\b2\b/.test(value.text), 'the status bar with its live counters');

    assert.equal(bar.text.includes('Stars spent'), false, 'the Stars-spent stat is gone');
    assert.ok(bar.text.includes('Online'), 'the online tile is labelled');
    assert.ok(bar.text.includes('Tickets'), 'the ticket tile is labelled');
    assert.ok(/\b2\b/.test(bar.text), 'the ticket count is the live spin balance');
    assert.ok(bar.text.includes('Gram'), 'the Gram tile is labelled');
    // The bar leads with the online count, then the spins entry, then Gram.
    const onlineIndex = bar.text.indexOf('Online');
    const ticketsIndex = bar.text.indexOf('Tickets');
    const gramIndex = bar.text.indexOf('Gram');
    assert.ok(onlineIndex < ticketsIndex && ticketsIndex < gramIndex,
      'the online count leads, followed by the spins entry and Gram');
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

    // Gift update info must open its OWN dialog: edit-profile title, and the
    // request it sends is kind edit_profile, never tickets.
    await page.evaluate(`document.querySelector('[data-testid="admin-gift-update-info-all"]').click()`);
    const editDialog = await waitForPageValue(page, `(() => {
      const dialog = document.querySelector('[data-testid="gift-spin-dialog"]');
      return dialog ? { text: dialog.innerText, kind: dialog.getAttribute('data-gift-kind') } : null;
    })()`, (value) => value !== null, 'the gift update info dialog');
    assert.equal(editDialog.kind, 'edit_profile', 'the update-info dialog is locked to edit_profile');
    assert.match(editDialog.text, /Gift update info/, 'the update-info dialog is titled for edit profile');
    assert.doesNotMatch(editDialog.text, /Gift tickets/, 'the update-info dialog never says Gift tickets');
    await page.evaluate(`document.querySelector('[data-testid="gift-spin-confirm"]').click()`);
    const editPosted = await waitForPageValue(page, `(() => {
      const call = (window.__statusCalls || []).find((c) => c.path === '/api/admin/gifts' && c.body.kind);
      return call ? call.body : null;
    })()`, (value) => value !== null, 'the edit-profile gift request');
    assert.equal(editPosted.kind, 'edit_profile', 'gift update info gifts edit profile, not tickets');
    assert.equal(editPosted.amount, 1, 'exactly one edit-profile update per user is sent');

    // Reopen the admin menu for the tickets dialog, once the edit dialog
    // has closed and the admin gear is present again.
    await waitForPageValue(page, `document.querySelector('[data-testid="gift-spin-dialog"]') === null`, (value) => value === true, 'the edit dialog to close');
    await waitForPageValue(page, `(() => {
      if (document.querySelector('[data-testid="admin-gift-spins-all"]')) return true;
      const adminButton = [...document.querySelectorAll('button')]
        .find((button) => button.getAttribute('aria-label') === 'Admin Menu');
      if (adminButton && !window.__giftAdminReopenClicked) {
        window.__giftAdminReopenClicked = true;
        adminButton.click();
      } else if (!adminButton && !window.__giftPinReopenClicked) {
        const pin = document.querySelector('.leaflet-marker-icon');
        if (pin) { window.__giftPinReopenClicked = true; pin.click(); }
      }
      return Boolean(document.querySelector('[data-testid="admin-gift-spins-all"]'));
    })()`, (value) => value === true, 'the admin menu again');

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
        amount: dialog.querySelector('[data-testid="gift-spin-amount"]'),
        recipients: dialog.querySelector('[data-testid="gift-spin-recipients"]')?.value || '',
      };
    })()`, (value) => value !== null, 'the gift dialog');

    assert.deepEqual(dialog.selects.map((x) => x.testId), ['gift-duration'], 'only the duration dropdown is shown, gift type is locked');
    assert.deepEqual(dialog.selects[0].options, ['1', '3', '7', '14', '30', '90', '180', '365'], 'duration options');
    assert.match(dialog.text, /Gift tickets/, 'the dialog is titled');
    assert.doesNotMatch(dialog.text, /Gift update info/, 'the tickets dialog never says Gift update info');
    assert.equal(dialog.amount, null, 'there is no per-user amount field; each user gets exactly one');
    assert.equal(dialog.recipients, '0', 'the recipient box defaults to 0, meaning everyone');

    // Recipients and the claim window share one row.
    const layout = await page.evaluate(`(() => {
      const recipients = document.querySelector('[data-testid="gift-spin-recipients"]').getBoundingClientRect();
      const duration = document.querySelector('[data-testid="gift-duration"]').getBoundingClientRect();
      return { recipientsTop: recipients.top, durationTop: duration.top, recipientsLeft: recipients.left, durationLeft: duration.left };
    })()`);
    assert.ok(
      Math.abs(layout.recipientsTop - layout.durationTop) < 2,
      `the recipient count and claim window sit on the same line (${layout.recipientsTop} vs ${layout.durationTop})`,
    );
    assert.ok(layout.recipientsLeft < layout.durationLeft, 'the recipient count comes first');

    await page.evaluate(`(() => {
      const set = (testId, value) => {
        const el = document.querySelector('[data-testid="' + testId + '"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('gift-spin-recipients', '10');
    })()`);
    await delay(200);

    await page.evaluate(`document.querySelector('[data-testid="gift-spin-confirm"]').click()`);
    const posted = await waitForPageValue(page, `(() => {
      const call = (window.__statusCalls || []).filter((c) => c.path === '/api/admin/gifts' && c.body.kind).at(-1);
      return call && call.body.kind === 'tickets' ? call.body : null;
    })()`, (value) => value !== null, 'the gift request');

    assert.equal(posted.kind, 'tickets', 'gift kind is sent');
    assert.equal(posted.amount, 1, 'exactly one ticket per user is sent');
    assert.equal(posted.cap, 10, 'the recipient cap is sent');
    assert.equal(posted.durationDays, 7, 'the claim duration is sent');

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
