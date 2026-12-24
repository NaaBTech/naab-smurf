import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEntry = resolve(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const DIST_INDEX = resolve(ROOT, 'dist', 'index.html');
const PREVIEW_HOST = '127.0.0.1';
const rawPort = process.env.QA_PORT;
let PREVIEW_PORT = 4189;
if (rawPort !== undefined && rawPort !== '') {
  const requestedPort = Number(rawPort);
  if (!Number.isInteger(requestedPort) || requestedPort < 1 || requestedPort > 65535) {
    throw new Error(`Invalid QA_PORT "${rawPort}": expected an integer in 1..65535`);
  }
  PREVIEW_PORT = requestedPort;
}
const ORIGIN = `http://${PREVIEW_HOST}:${PREVIEW_PORT}/draft/`;

const VIEWPORTS = [
  [375, 812],
  [768, 1024],
  [1440, 900],
];

const ROUTES = [
  { name: 'home', path: '', readySelector: 'canvas.hero-scene__embers', settleMs: 1100 },
  { name: 'lab', path: 'lab', readySelector: '.lab', settleMs: 650 },
  { name: 'meta', path: 'meta', readySelector: '.meta-list', settleMs: 650 },
  { name: 'blitz', path: 'blitz', readySelector: '.blitz-setup', settleMs: 650 },
];

const sleep = (ms) => new Promise((resolveTimer) => setTimeout(resolveTimer, ms));

function resolveChromeBinary() {
  // An explicitly configured CHROME_BIN that does not exist is a setup
  // error, not a cue to silently fall back to some other browser.
  if (process.env.CHROME_BIN && !existsSync(process.env.CHROME_BIN)) {
    throw new Error(
      `CHROME_BIN is set to "${process.env.CHROME_BIN}" but that file does not exist. Fix CHROME_BIN or unset it.`,
    );
  }
  const candidates = [
    process.env.CHROME_BIN,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  for (const dir of (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':')) {
    if (!dir) continue;
    for (const bin of ['google-chrome', 'chromium', 'chromium-browser', 'chrome.exe', 'msedge.exe']) {
      const full = join(dir, bin);
      if (existsSync(full)) return full;
    }
  }
  return null;
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      // Per-attempt timeout: a silent server must not hang past the deadline.
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {
      /* server starting */
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

const AUDIT_SCRIPT = `(() => {
  const vw = innerWidth;
  const overflow = document.documentElement.scrollWidth > vw + 1;
  const wide = [];
  if (overflow) {
    for (const node of document.querySelectorAll('body *')) {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1.5) {
        const tag = node.className && typeof node.className === 'string'
          ? '.' + node.className.trim().split(/\\s+/).slice(0, 2).join('.')
          : node.tagName.toLowerCase();
        wide.push(tag + ' right=' + Math.round(r.right));
        if (wide.length >= 5) break;
      }
    }
  }

  const small = [];
  for (const node of document.querySelectorAll('a, button, select, input, [role="button"]')) {
    const r = node.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.width < 24 || r.height < 24) {
      const label = (node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 32);
      small.push(node.tagName.toLowerCase() + ' "' + label + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }

  const brokenImages = [];
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && img.complete && img.naturalWidth === 0) {
      brokenImages.push(img.getAttribute('src') || 'img');
    }
  }

  const subnav = document.querySelector('.subpage-nav');
  const subnavOffset = subnav
    ? Math.round(subnav.getBoundingClientRect().left + subnav.getBoundingClientRect().width / 2 - document.documentElement.clientWidth / 2)
    : null;

  return {
    vw,
    overflow,
    wide,
    small: small.slice(0, 8),
    brokenImages: brokenImages.slice(0, 8),
    subnavOffset,
  };
})()`;

async function run() {
  if (!existsSync(DIST_INDEX)) {
    throw new Error('Missing dist/index.html — run "npm run build:draft" first.');
  }
  // This script previews with --base=/draft/; a root-base dist would fail
  // confusingly mid-sweep, so assert the draft build up front.
  const distHtml = await readFile(DIST_INDEX, 'utf8');
  if (!distHtml.includes('/draft/assets/')) {
    throw new Error('dist/index.html is not a /draft/ build — run "npm run build:draft" first (this QA preview uses --base=/draft/).');
  }

  const chromePath = resolveChromeBinary();
  if (!chromePath) {
    throw new Error(
      'No Chromium/Chrome binary found. Set CHROME_BIN or install Google Chrome/Chromium.',
    );
  }

  const profileDir = await mkdtemp(join(tmpdir(), 'naab-smurf-qa-'));
  let previewProc = null;
  let chromeProc = null;
  let ws = null;
  let cleanedUp = false;

  const waitForExit = (proc) =>
    new Promise((resolveExit) => {
      if (!proc || proc.exitCode !== null) {
        resolveExit();
        return;
      }
      const timer = setTimeout(resolveExit, 3000);
      proc.once('exit', () => {
        clearTimeout(timer);
        resolveExit();
      });
    });

  // Await process exit before removing the profile dir: on Windows a still-
  // running Chrome holds the profile lock and the preview port stays bound.
  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    try {
      ws?.close();
    } catch {
      /* ignore close errors */
    }
    try {
      chromeProc?.kill();
    } catch {
      /* ignore process errors */
    }
    try {
      previewProc?.kill();
    } catch {
      /* ignore process errors */
    }
    await waitForExit(chromeProc);
    await waitForExit(previewProc);
    await rm(profileDir, { recursive: true, force: true }).catch(() => {});
  };
  const onSignal = async (signal) => {
    await cleanup();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  try {
    previewProc = spawn(
      process.execPath,
      [
        viteEntry,
        'preview',
        '--host',
        PREVIEW_HOST,
        '--port',
        String(PREVIEW_PORT),
        '--strictPort',
        '--base=/draft/',
      ],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    // Drain both pipes: a chatty child filling an unread pipe buffer would
    // block on write and hang the sweep.
    previewProc.stdout.resume();
    previewProc.stderr.resume();

    await waitForHttp(ORIGIN);
    // --strictPort makes a foreign server on the port fail our preview
    // spawn; if it exited, whatever answered waitForHttp is not our build.
    if (previewProc.exitCode !== null) {
      throw new Error(
        `Preview server exited (code ${previewProc.exitCode}) but ${ORIGIN} answered; refusing to QA a foreign server.`,
      );
    }
    const servedHtml = await (await fetch(ORIGIN, { signal: AbortSignal.timeout(5000) })).text();
    const assetMatch = distHtml.match(/\/draft\/assets\/[A-Za-z0-9._-]+\.js/);
    if (!assetMatch || !servedHtml.includes(assetMatch[0])) {
      throw new Error('Served HTML does not reference the dist bundle; refusing to QA a foreign server.');
    }
    // The SPA fallback is part of the artifact: a dist without .htaccess
    // (or with a root RewriteBase) breaks every deep link in production.
    const htaccessPath = resolve(ROOT, 'dist', '.htaccess');
    const htaccess = existsSync(htaccessPath) ? await readFile(htaccessPath, 'utf8') : '';
    if (!/^\s*RewriteBase\s+\/draft\/$/m.test(htaccess)) {
      throw new Error('dist/.htaccess missing or RewriteBase is not /draft/; deep links would break in production.');
    }

    // Root-level files live beside index.html in dist (icons, manifest,
    // robots). A partial upload that only ships assets/ passes image checks
    // in the DOM but 404s these — verify every one resolves before booting.
    const missingRootAssets = [];
    // Expected Content-Type per root asset: a 200 with the wrong type
    // (e.g. the SPA shell served as text/html for a missing manifest, or a
    // misconfigured host mime map) breaks icons/manifest just as surely.
    const rootAssetTypes = {
      'icon-192.png': ['image/png'],
      'icon-512.png': ['image/png'],
      'favicon.ico': ['image/x-icon', 'image/vnd.microsoft.icon'],
      'favicon.svg': ['image/svg+xml'],
      'og-cover.png': ['image/png'],
      'robots.txt': ['text/plain'],
      'site.webmanifest': ['application/manifest+json'],
    };
    for (const [asset, expectedTypes] of Object.entries(rootAssetTypes)) {
      // Check the artifact on disk first: vite preview also serves public/,
      // which would mask a file missing from dist/ — the upload is dist/.
      if (!existsSync(resolve(ROOT, 'dist', asset))) {
        missingRootAssets.push(`${asset} (missing from dist/)`);
        continue;
      }
      try {
        const res = await fetch(`${ORIGIN}${asset}`, { signal: AbortSignal.timeout(5000) });
        await res.arrayBuffer().catch(() => {});
        if (!res.ok) {
          missingRootAssets.push(`${asset} (HTTP ${res.status})`);
          continue;
        }
        const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!expectedTypes.includes(contentType)) {
          missingRootAssets.push(
            `${asset} (Content-Type ${contentType || '(none)'}, expected ${expectedTypes.join(' or ')})`,
          );
        }
      } catch (error) {
        missingRootAssets.push(`${asset} (${error.message})`);
      }
    }

    // Hero/ability portraits are copied verbatim from public/; a partial
    // copy or partial upload leaves the DOM checks green (only rendered
    // heroes are fetched) while other heroes 404 in production.
    const countFiles = async (dir) => {
      try {
        const entries = await readdir(dir, { recursive: true, withFileTypes: true });
        return entries.filter((entry) => entry.isFile()).length;
      } catch {
        return 0;
      }
    };
    for (const dir of ['heroes', 'abilities']) {
      const [publicCount, distCount] = await Promise.all([
        countFiles(resolve(ROOT, 'public', dir)),
        countFiles(resolve(ROOT, 'dist', dir)),
      ]);
      if (publicCount === 0 || distCount !== publicCount) {
        missingRootAssets.push(
          `${dir}/ file count mismatch (public ${publicCount}, dist ${distCount})`,
        );
      }
    }

    const chromeArgs = [
      '--headless=new',
      '--disable-gpu',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--window-size=1440,900',
      ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
      'about:blank',
    ];
    chromeProc = spawn(chromePath, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    // Drain stdout; stderr is drained by the DevTools listener below.
    chromeProc.stdout.resume();

    const wsUrl = await new Promise((resolveWs, rejectWs) => {
      const deadline = setTimeout(() => rejectWs(new Error('Chrome DevTools startup timed out')), 30000);
      const onData = (chunk) => {
        const match = chunk.toString().match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
          clearTimeout(deadline);
          resolveWs(match[1]);
        }
      };
      chromeProc.stderr.on('data', onData);
      chromeProc.once('exit', (code) => {
        clearTimeout(deadline);
        rejectWs(new Error(`Chrome exited prematurely with code ${code}`));
      });
    });

    // Keep stderr draining for the rest of the run so Chrome never blocks
    // on a full pipe buffer.
    chromeProc.stderr.resume();

    const targets = await (
      await fetch(`${wsUrl.replace(/^ws:/, 'http:').split('/devtools/')[0]}/json`, {
        signal: AbortSignal.timeout(5000),
      })
    ).json();
    const pageTarget = targets.find((item) => item.type === 'page') ?? targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Unable to attach to Chrome page target.');
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolveOpen, rejectOpen) => {
      ws.addEventListener('open', resolveOpen, { once: true });
      ws.addEventListener('error', rejectOpen, { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    const events = [];

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        events.push(`exception: ${msg.params.exceptionDetails.text}`);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        // console.error on a normal route is a failure (e.g. the error
        // boundary logging a render crash). Events are reset per route and
        // the reduced-motion check does not read them, so only the four
        // normal routes are held to this.
        const text = (msg.params.args || [])
          .map((arg) => arg.value ?? arg.description ?? arg.type)
          .join(' ')
          .slice(0, 200);
        events.push(`console.error: ${text}`);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        events.push(`log: ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`.trim());
      } else if (msg.method === 'Network.loadingFailed') {
        events.push(`request failed: ${msg.params.errorText} ${msg.params.type}`);
      }
    });

    // Reject every in-flight CDP call when the socket dies; otherwise a
    // crashed Chrome hangs the sweep until the outer CI timeout.
    const rejectPending = () => {
      for (const entry of pending.values()) {
        entry.reject(new Error('Chrome DevTools connection closed'));
      }
      pending.clear();
    };
    ws.addEventListener('close', rejectPending);
    ws.addEventListener('error', rejectPending);

    const send = (method, params = {}) => {
      const id = nextId++;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`CDP ${method} timed out after 30000ms`));
        }, 30000);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            res(value);
          },
          reject: (error) => {
            clearTimeout(timer);
            rej(error);
          },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    };

    const evaluate = async (expression) => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text ?? 'Evaluation failed');
      return res.result.value;
    };

    const waitForExpr = async (expression, timeoutMs = 30000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          if (await evaluate(expression)) return;
        } catch {
          /* page navigating */
        }
        await sleep(100);
      }
      let where = 'unknown';
      try {
        where = await evaluate(
          "location.href + ' readyState=' + document.readyState + ' body=' + (document.body?.innerText || '').slice(0, 200).replace(/\\s+/g, ' ')",
        );
      } catch {
        /* page unreachable */
      }
      throw new Error(`Timed out waiting for selector check: ${expression} at ${where} events=${JSON.stringify(events)}`);
    };

    await send('Runtime.enable');
    await send('Log.enable');
    await send('Network.enable');
    await send('Page.enable');

    const desktopOffsets = {};
    const failures = [];
    for (const missing of missingRootAssets) {
      failures.push(`root asset missing from dist: ${missing} — rebuild and upload the full dist contents`);
    }
    let checks = 0;

    for (const [width, height] of VIEWPORTS) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width <= 760,
        screenWidth: width,
        screenHeight: height,
      });

      for (const route of ROUTES) {
        checks += 1;
        events.length = 0;
        await send('Page.navigate', { url: ORIGIN + route.path });
        await waitForExpr("document.readyState === 'complete'");
        await waitForExpr(`Boolean(document.querySelector(${JSON.stringify(route.readySelector)}))`);
        await evaluate('document.fonts.ready.then(() => true)');
        await sleep(route.settleMs);

        const metrics = await evaluate(AUDIT_SCRIPT);
        const tag = `${width}x${height}/${route.name}`;
        if (metrics.overflow) failures.push(`${tag}: horizontal overflow (${metrics.wide.join(', ')})`);
        if (metrics.small.length) failures.push(`${tag}: targets <24px (${metrics.small.join(', ')})`);
        if (metrics.brokenImages.length) failures.push(`${tag}: broken images (${metrics.brokenImages.join(', ')})`);
        if (events.length) failures.push(`${tag}: runtime/network errors (${events.join('; ')})`);
        if (width === 1440 && route.name !== 'home' && metrics.subnavOffset !== null) {
          desktopOffsets[route.name] = metrics.subnavOffset;
          if (Math.abs(metrics.subnavOffset) > 2) {
            failures.push(`${tag}: subpage-nav off-center by ${metrics.subnavOffset}px`);
          }
        }
      }
    }

    const offsetValues = Object.values(desktopOffsets);
    if (offsetValues.length >= 2) {
      const drift = Math.max(...offsetValues) - Math.min(...offsetValues);
      if (drift > 2) {
        failures.push(`desktop subpage-nav center drift ${drift}px (${JSON.stringify(desktopOffsets)})`);
      }
    }

    // Reduced-motion check on 1280x720 home route.
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1280,
      screenHeight: 720,
    });
    await send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await send('Page.navigate', { url: ORIGIN });
    await waitForExpr("document.readyState === 'complete'");
    await waitForExpr("Boolean(document.querySelector('.hero-scene.is-static'))");
    await sleep(450);

    const reduced = await evaluate(`(() => {
      const canvas = document.querySelector('canvas.hero-scene__embers');
      if (!canvas) return { lit: 0 };
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let lit = 0;
      for (let i = 3; i < data.length; i += 4 * 97) if (data[i] > 12) lit += 1;
      return { lit };
    })()`);
    checks += 1;
    if (reduced.lit === 0) failures.push('1280x720/reduced-motion: hero canvas did not render static ember emblem');

    console.log(
      JSON.stringify(
        {
          ok: failures.length === 0,
          checks,
          viewports: VIEWPORTS.map(([w, h]) => `${w}x${h}`),
          routes: ROUTES.map((r) => r.name),
          desktopSubnavOffsetsPx: desktopOffsets,
          reducedMotionLitSamples: reduced.lit,
          failures,
        },
        null,
        2,
      ),
    );

    if (failures.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await cleanup();
  }
}

await run();
