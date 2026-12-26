// Browser coverage for the spin wheel panel: the rail must still be the star
// menu, the ticket slot must be the wheel, the panel must open on a click, the
// disc must actually draw, and no published odds/percentages may appear.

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

function spinBootstrap() {
  return `(() => {
    const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
      status, headers: { 'content-type': 'application/json' },
    });
    const profile = {
      id: 'tg_111222', name: 'Spin Tester', username: 'spin_tester', avatar: '',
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
    window.__spinCalls = [];
    window.Telegram = {
      WebApp: {
        initData: 'query_id=browser-test&auth_date=1791676800&hash=browser-test',
        initDataUnsafe: {
          user: { id: 111222, first_name: 'Spin Tester', username: 'spin_tester', language_code: 'en' },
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
      window.__spinCalls.push(url.pathname);
      switch (url.pathname) {
        case '/api/auth':
          return json({ profile, role: 'user', bot: 'botB', globalVipUntil: 0, telegramPremium: false });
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
            chances: 2, chancesExpireAt: null, odds, starsPrice: 100, tonAmount: 1,
            canSpin: true, canPurchase: true, usernameRequired: false, recentWins: [],
          });
        case '/api/messages/feed':
          return json({ starsPrice: 0, messages: [] });
        default:
          return json({ error: 'unmocked endpoint' }, 404);
      }
    };
  })();
`;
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

const wheelDialog = `[...document.querySelectorAll('[role="dialog"]')]
  .find((node) => node.getAttribute('aria-label') === 'Wheel of Fortune')`;

test('the star menu keeps its own button and only the ticket item opens the wheel', {
  skip: browserAvailable ? false : 'requires the installed Chromium browser',
  timeout: 180_000,
}, async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'spin-wheel-'));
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
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: spinBootstrap() });
    await page.send('Page.navigate', { url: `${viteBase}/test/fixtures/paid-access-reopen.browser.html` });

    await waitForPageValue(
      page,
      `Boolean(document.querySelector('aside'))`,
      (value) => value === true,
      'the star menu rail',
    );

    // The rail is collapsed by default; open it the way a user does.
    await page.evaluate(`document.querySelector('aside button').click()`);
    const rail = await waitForPageValue(page, `(() => {
      const aside = document.querySelector('aside');
      const buttons = [...aside.querySelectorAll('button')].map((button) => button.textContent.trim());
      return buttons.length >= 2 ? buttons : null;
    })()`, (value) => Array.isArray(value), 'the opened star menu');
    assert.equal(rail[0], '⭐', 'the rail button stays the star menu');
    assert.equal(rail[1], '🎡2', 'the ticket slot is the wheel and shows the chance count');

    await page.evaluate(`document.querySelectorAll('aside button')[1].click()`);
    const panel = await waitForPageValue(page, `(() => {
      const dialog = ${wheelDialog};
      if (!dialog) return null;
      const canvas = dialog.querySelector('canvas');
      return {
        text: dialog.innerText,
        buttons: [...dialog.querySelectorAll('button')].map((button) => button.textContent.trim()),
        hasCanvas: Boolean(canvas),
        details: dialog.querySelectorAll('details').length,
      };
    })()`, (value) => value?.hasCanvas === true, 'the wheel panel');

    assert.ok(panel.text.includes('Wheel of Fortune'), 'the panel names the wheel');
    assert.ok(panel.text.includes('Spins left: 2'), 'the panel shows the remaining spins');
    assert.ok(panel.buttons.includes('Buy spin · 100 ⭐'), 'the Stars price rail is present');
    assert.ok(panel.buttons.includes('Buy spin · 1 TON'), 'the TON price rail is present');
    assert.ok(panel.buttons.includes('Close'), 'the panel offers a way out');
    assert.equal(panel.details, 0, 'the odds disclosure is gone');
    assert.ok(!panel.text.includes('%'), 'no chance percentage is published');
    assert.ok(!panel.text.includes('Chances per spin'), 'the odds heading is gone');

    // The disc has to actually paint. It used to stay blank because the draw
    // effect ran once, before the panel (and its canvas) existed.
    const painted = await page.evaluate(`(() => {
      const canvas = ${wheelDialog}.querySelector('canvas');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let index = 0; index < data.length; index += 4) {
        if (data[index + 3] > 0) colors.add(data[index] + ',' + data[index + 1] + ',' + data[index + 2]);
      }
      return colors.size;
    })()`);
    assert.ok(painted > 8, `the wheel must draw its coloured slices (saw ${painted} colours)`);

    await page.evaluate(`(() => {
      const dialog = ${wheelDialog};
      [...dialog.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Close').click();
    })()`);
    const closed = await waitForPageValue(page, `(${wheelDialog}) === undefined`, (value) => value === true, 'the panel to close');
    assert.equal(closed, true, 'closing the panel returns to the app');

    const screenshot = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(tempDir, 'spin-wheel.png'), Buffer.from(screenshot.data, 'base64'));
  } finally {
    try { page?.close(); } catch {}
    vite.kill('SIGKILL');
    browser.kill('SIGKILL');
    await removeTempDir(tempDir);
  }
});
