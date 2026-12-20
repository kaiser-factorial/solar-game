import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

export function chrome() {
  const executable = process.env.MOON_CHROME || [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find(existsSync);
  assert(executable && existsSync(executable), 'Set MOON_CHROME to a Chrome or Chromium executable.');
  return executable;
}

// Read the static entry point once, rejecting redirects. Add a browser-level
// network policy before scripts run, including for WebSockets and fetch.
export async function offlineSite() {
  assert(process.env.MOON_QA_URL, 'Set MOON_QA_URL to the sanitized loopback build. See scripts/offline/README.md.');
  const url = new URL(process.env.MOON_QA_URL);
  assert(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    && !url.username && !url.password && !url.search && !url.hash,
    'Only a loopback HTTP URL without credentials, query or fragment is allowed.');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200, 'Expected HTTP 200 from the static build');
  const body = await response.text();
  assert(/src="[^"]*assets\/[^"]+\.js"/.test(body) && !body.includes('@vite/client'),
    'Expected a Vite dist build. Do not point this test at the development server.');
  return { url, body };
}

const onlineControls = '#ss-play, #ss-online';
const policy = "default-src 'self'; connect-src 'none'; worker-src 'none'; frame-src 'none'; " +
  "form-action 'none'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'";

// A new browser and disposable profile for each case, including headless
// shells that do not support multiple incognito contexts in one process.
export async function runCase(site, name, viewport, test) {
  const args = ['--disable-background-networking', '--no-proxy-server'];
  if (process.env.MOON_SINGLE_PROCESS === '1') {
    args.push('--single-process', '--in-process-gpu', '--enable-unsafe-swiftshader');
  }
  const browser = await puppeteer.launch({ executablePath: chrome(), args, headless: 'shell' });
  let failure;
  const fail = message => { failure ??= new Error(message); };
  try {
    const page = await browser.newPage();
    await page.setViewport(viewport);
    page.setDefaultTimeout(10000);
    await page.setRequestInterception(true);
    page.on('request', request => {
      const u = new URL(request.url());
      // Puppeteer may include a client-only fragment when reloading the
      // intercepted index. Serve the same local HTML without a network fetch.
      u.hash = '';
      if (u.href === site.url.href && request.method() === 'GET' && request.resourceType() === 'document') {
        return request.respond({ body: site.body, contentType: 'text/html; charset=utf-8',
          headers: { 'Content-Security-Policy': policy } });
      }
      if (['data:', 'blob:'].includes(u.protocol)
        || (u.origin === site.url.origin && request.method() === 'GET'
          && ['script', 'stylesheet', 'image', 'media', 'font'].includes(request.resourceType()))) {
        return request.continue();
      }
      fail('Blocked a nonlocal or non-static request (' + request.resourceType() + ')');
      return request.abort();
    });
    page.on('pageerror', error => fail(error.message));
    page.on('error', error => fail(error.message));
    await page.exposeFunction('offlineFailure', fail);
    await page.evaluateOnNewDocument(selector => {
      addEventListener('securitypolicyviolation', e => window.offlineFailure('Blocked by ' + e.violatedDirective));
      new MutationObserver(() => {
        if (document.querySelector(selector)) window.offlineFailure('Online sign-in UI present. Rebuild offline.');
      }).observe(document, { childList: true, subtree: true });
    }, onlineControls);
    await page.goto(site.url.href);
    await page.waitForSelector('#ss-guest', { visible: true });
    assert.equal(await page.$(onlineControls), null, 'Online sign-in UI present. Rebuild offline.');
    if (failure) throw failure;
    await test(page);
    if (failure) throw failure;
    console.log('PASS', name);
  } catch (error) {
    throw new Error(name + ' — ' + (failure || error).message, { cause: failure || error });
  } finally {
    await browser.close();
  }
}
