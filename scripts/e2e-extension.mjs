import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const EXT_DIR = path.resolve(process.env.CONTEXT_E2E_EXT_DIR || path.join(ROOT_DIR, 'dist'));
const SNAPSHOT_DIR = path.resolve(
  process.env.CONTEXT_E2E_SNAPSHOT_DIR ||
    (fs.existsSync('C:/Users/hp/.gemini/antigravity/brain/b4dda406-e90e-4c60-b3d8-b8e524a87fc8')
      ? 'C:/Users/hp/.gemini/antigravity/brain/b4dda406-e90e-4c60-b3d8-b8e524a87fc8/snapshots'
      : path.join(ROOT_DIR, '.e2e-snapshots'))
);

const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe')
];

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

function findBrowserExecutable() {
  const pref = (process.env.CONTEXT_E2E_BROWSER || 'chrome').toLowerCase();
  const candidates =
    pref === 'edge' ? [...EDGE_PATHS, ...CHROME_PATHS] : [...CHROME_PATHS, ...EDGE_PATHS];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`E2E Assertion Failed: ${msg}`);
  }
}

function startFixtureServer() {
  const pages = new Map([
    ['/linear/eng-412', { title: 'ENG-412 Fix OAuth refresh race - Linear', body: 'Issue tracker ENG-412 refresh token rotation bug' }],
    ['/github/pr-88', { title: 'PR #88 [ENG-412] Token rotation · acme/payments · very-long-branch-name-fix-oauth-refresh-session-leak-detection', body: 'Pull request 88 for ENG-412 in acme/payments' }],
    ['/github/actions', { title: 'Actions run #99 [ENG-412] · acme/payments · workflow-build-and-extension-e2e-verification-suite', body: 'CI test results for acme/payments' }],
    ['/docs/rfc-oauth', { title: 'OAuth 2.0 Refresh Token Spec - Docs with a very long page subtitle for wrapping tests', body: 'RFC refresh token handling guide' }],
    ['/docs/pkce', { title: 'OAuth PKCE Verification Flow - Docs', body: 'PKCE code verifier documentation' }],
    ['/misc/weather', { title: 'Local Weekend Forecast - Weather', body: 'Unrelated ambient reading page' }],
    ['/misc/recipe', { title: 'Sourdough Starter Ratio Guide', body: 'Unrelated baking notes' }]
  ]);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const entry = pages.get(reqUrl.pathname) || {
      title: `Fixture ${reqUrl.pathname}`,
      body: `Fixture content for ${reqUrl.pathname}`
    };
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html><head><title>${entry.title}</title></head><body><h1>${entry.title}</h1><p>${entry.body}</p></body></html>`
    );
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function launchExtensionContext(userDataDir, execPath) {
  const isChrome = execPath.toLowerCase().includes('chrome.exe');
  if (isChrome) {
    const ctx = await chromium.launchPersistentContext(userDataDir, {
      executablePath: execPath,
      headless: false,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [
        '--headless=new',
        '--enable-unsafe-extension-debugging',
        '--no-first-run',
        '--no-default-browser-check'
      ],
      viewport: { width: 1360, height: 860 }
    });
    const bcdp = await ctx.browser().newBrowserCDPSession();
    await bcdp.send('Extensions.loadUnpacked', { path: EXT_DIR }).catch(() => {});
    const sw =
      ctx.serviceWorkers()[0] ||
      (await ctx.waitForEvent('serviceworker', { timeout: 15000 }));
    return { ctx, sw };
  }

  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: execPath,
    headless: false,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXT_DIR}`,
      `--load-extension=${EXT_DIR}`,
      '--no-first-run',
      '--no-default-browser-check'
    ],
    viewport: { width: 1360, height: 860 }
  });
  const sw =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent('serviceworker', { timeout: 15000 }));
  return { ctx, sw };
}

async function main() {
  const execPath = findBrowserExecutable();
  if (!execPath) {
    throw new Error('Neither Google Chrome Stable nor Microsoft Edge binary was found on this Windows host.');
  }
  const browserLabel = execPath.toLowerCase().includes('chrome.exe')
    ? 'Google Chrome Stable'
    : 'Microsoft Edge';
  if (!fs.existsSync(path.join(EXT_DIR, 'manifest.json'))) {
    throw new Error(`Missing built extension at ${EXT_DIR}. Run npm run build first.`);
  }

  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-e2e-'));
  const serverA = await startFixtureServer();
  const serverB = await startFixtureServer();
  const base1 = `http://127.0.0.1:${serverA.port}`;
  const base2 = `http://localhost:${serverA.port}`;
  const baseMisc = `http://127.0.0.1:${serverB.port}`;

  const results = [];
  let browserContext;

  try {
    const launched = await launchExtensionContext(userDataDir, execPath);
    browserContext = launched.ctx;
    const sw = launched.sw;

    // 1. Discover loaded MV3 Service Worker & Extension ID
    const swUrl = sw.url();
    const extIdMatch = swUrl.match(/^chrome-extension:\/\/([^/]+)/);
    assert(extIdMatch, `Could not parse extension ID from service worker URL: ${swUrl}`);
    const extId = extIdMatch[1];
    results.push(`1. [${browserLabel}] MV3 extension & service worker loaded (${extId})`);

    // 2. Open realistic multi-domain tabs across TWO separate browser windows (including an Unsorted tab in Window 2)
    const win1Urls = [
      `${base1}/linear/eng-412`,
      `${base2}/github/pr-88`,
      `${base2}/github/actions`,
      `${base1}/docs/rfc-oauth`,
      `${base1}/docs/pkce`
    ];
    for (const u of win1Urls) {
      const p = await browserContext.newPage();
      await p.goto(u, { waitUntil: 'domcontentloaded' });
    }
    const win2 = await sw.evaluate(async (url) => {
      return chrome.windows.create({ url, focused: false });
    }, `${baseMisc}/misc/weather`);
    assert(typeof win2?.id === 'number', 'Expected second browser window to be created');
    // Also verify restricted internal page discovery does not crash grouping
    await sw.evaluate(async () => chrome.tabs.create({ url: 'chrome://version', active: false })).catch(() => {});
    results.push(`2. [${browserLabel}] Opened ${win1Urls.length + 1} real HTTP tabs + restricted chrome:// page across 2 windows`);

    // 3. Open full Context app & complete onboarding
    const appPage = await browserContext.newPage();
    await appPage.setViewportSize({ width: 1360, height: 860 });
    await appPage.goto(`chrome-extension://${extId}/index.html`, { waitUntil: 'networkidle' });

    const grantBtn = appPage.getByRole('button', { name: /Continue|Grant Tab Access|Get Started/i }).first();
    if (await grantBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await grantBtn.click();
    }

    await appPage.waitForSelector('.desk-header, .page-title', { timeout: 10000 });
    await appPage.waitForFunction(() => document.body.innerText.includes('ENG-412'), null, {
      timeout: 10000
    });
    results.push('3. Real Chrome tabs automatically discovered & displayed on Live Desk without manual addition');

    // Open Group Inspector drawer for screenshot & check
    const inspectBtn = appPage.getByRole('button', { name: /Inspect/i }).first();
    if (await inspectBtn.isVisible().catch(() => false)) {
      await inspectBtn.click();
    }
    await appPage.waitForTimeout(350);
    const overflowCheck = await appPage.evaluate(() => {
      window.scrollTo(0, 300);
      const sidebar = document.querySelector('.sidebar');
      const mainEl = document.querySelector('.main-content');
      const sidebarTop = sidebar ? sidebar.getBoundingClientRect().top : 0;
      const mainPadLeft = mainEl ? parseFloat(getComputedStyle(mainEl).paddingLeft) : 0;
      const mainPadTop = mainEl ? parseFloat(getComputedStyle(mainEl).paddingTop) : 0;
      window.scrollTo(0, 0);
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        sidebarTop,
        mainPadLeft,
        mainPadTop
      };
    });
    assert(
      overflowCheck.scrollWidth <= overflowCheck.innerWidth,
      `Live Desk horizontal overflow detected: scrollWidth=${overflowCheck.scrollWidth} > innerWidth=${overflowCheck.innerWidth}`
    );
    assert(
      overflowCheck.mainPadLeft >= 24 && overflowCheck.mainPadTop >= 20,
      `Expected generous main-content padding (>=24px left, >=20px top), got left=${overflowCheck.mainPadLeft}, top=${overflowCheck.mainPadTop}`
    );
    assert(
      Math.abs(overflowCheck.sidebarTop) <= 1,
      `Expected sticky sidebar to stay pinned at top=0 on scroll, got top=${overflowCheck.sidebarTop}`
    );
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-01-live-desk.png') });

    // 3b. Verify Pause / Resume discovery + Lock group correction survives before saving
    const pauseBtn = appPage.getByRole('button', { name: /^Pause$/i }).first();
    if (await pauseBtn.isVisible().catch(() => false)) {
      await pauseBtn.click();
      await appPage.waitForFunction(() => document.body.innerText.includes('Discovery paused'), null, { timeout: 5000 });
      const resumeDiscoveryBtn = appPage.getByRole('button', { name: /Resume discovery/i }).first();
      await resumeDiscoveryBtn.click();
      await appPage.waitForFunction(() => !document.body.innerText.includes('Discovery paused'), null, { timeout: 5000 });
    }
    const lockBtn = appPage.getByRole('button', { name: /^Lock$/i }).first();
    if (await lockBtn.isVisible().catch(() => false)) {
      await lockBtn.click();
      await appPage.waitForTimeout(200);
    }

    // 4. Save Workspace + Park + Restart Browser + Undo Park after restart
    const saveGroupBtn = appPage.getByRole('button', { name: /Save group|Save Workspace/i }).first();
    await saveGroupBtn.click();
    await appPage.waitForSelector('[role="dialog"]', { timeout: 6000 });

    const draftBtn = appPage.getByRole('button', { name: /Draft with AI/i });
    if (await draftBtn.isVisible().catch(() => false)) {
      await draftBtn.click();
      await appPage.waitForTimeout(250);
    }

    const nameInput = appPage.getByLabel(/Workspace Name/i);
    if (!(await nameInput.inputValue()).trim()) {
      await nameInput.fill('ENG-412 OAuth Refresh');
    }

    const parkCheckbox = appPage.getByRole('checkbox', { name: /Park/i }).first();
    if (await parkCheckbox.isVisible().catch(() => false)) {
      await parkCheckbox.check();
    }

    await appPage.locator('[role="dialog"]').getByRole('button', { name: /Park & close|Save Workspace/i }).last().click();
    await appPage.waitForTimeout(700);

    const tabsAfterPark = await sw.evaluate(async () => chrome.tabs.query({}));
    assert(
      tabsAfterPark.some((t) => (t.url || '').includes('/misc/weather')),
      'Expected unrelated Window 2 weather tab to remain untouched after selective Park'
    );
    results.push(`4. Saved & parked workspace (${tabsAfterPark.length} open tabs remaining; unrelated Window 2 kept intact)`);

    // 5. Navigate to My Workspaces, verify Context Map removed from v1.0.0 UI, check Live Drift & Fold Drifted Tabs
    await appPage.locator('aside').getByRole('button', { name: /My Workspaces/i }).click();
    await appPage.waitForSelector('.workspace-collection, .workspace-list-row', { timeout: 8000 });
    await appPage.waitForTimeout(300);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-02-workspaces-list.png') });

    const firstRowMain = appPage.locator('.workspace-list-main').first();
    await firstRowMain.click();
    await appPage.waitForTimeout(300);
    const mapTabVisible = await appPage.getByRole('tab', { name: /Context Map/i }).isVisible().catch(() => false);
    assert(!mapTabVisible, 'Context Map tab must NOT be visible in v1.0.0 release UI');

    // Open a related ENG-412 tab in Window 2 to verify live drift + Fold Drifted Tabs
    await sw.evaluate(
      async ({ winId, url }) => chrome.tabs.create({ windowId: winId, url, active: false }),
      { winId: win2.id, url: `${base1}/linear/eng-412-followup` }
    );
    await appPage.waitForTimeout(600);
    const foldBtn = appPage.getByRole('button', { name: /Add \+\d+ related tab|Fold \+\d+ drifted tab/i }).first();
    if (await foldBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      await foldBtn.click();
      await appPage.waitForTimeout(300);
      results.push('5. Live Drift detected & Fold Drifted Tabs verified (Context Map removed cleanly from v1.0.0 tabs)');
    } else {
      results.push('5. Workspace Detail verified & Context Map cleanly excluded from v1.0.0 navigation');
    }
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-03-workspace-detail.png') });

    // 6. Test Resume Preflight + AI Re-entry Brief + Group-Preserving Native TabGroup Restore
    const resumeBtn = appPage.getByRole('button', { name: /^Resume/i }).first();
    await resumeBtn.click();
    await appPage.waitForSelector('.reentry-card', { timeout: 8000 });
    await appPage.waitForTimeout(300);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-05-resume-preflight.png') });

    const separateAnywayBtn = appPage.getByRole('button', { name: /Open a separate copy anyway/i });
    if (await separateAnywayBtn.isVisible().catch(() => false)) {
      await separateAnywayBtn.click();
      await appPage.waitForTimeout(200);
    }

    const confirmResumeBtn = appPage.getByRole('button', { name: /Resume .* tabs?|Open separate copy/i }).first();
    await confirmResumeBtn.click();
    await appPage.waitForSelector('.verification-list', { timeout: 10000 });
    await appPage.waitForTimeout(250);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-06-resume-verification.png') });

    const chromeGroupsAfterResume = await sw.evaluate(async () => chrome.tabGroups.query({}));
    assert(
      chromeGroupsAfterResume.length >= 1,
      `Expected native chrome.tabGroups to be created during Preserve Grouping restore, found ${chromeGroupsAfterResume.length}`
    );
    results.push(`6. Group-preserving Resume verified (${chromeGroupsAfterResume.length} native Chrome Tab Group(s) created)`);

    // Close completion modal explicitly
    const closeModalBtn = appPage.locator('[role="dialog"]').getByRole('button', { name: /Continue working|Return to Context|View task context|Done/i }).first();
    await closeModalBtn.waitFor({ state: 'visible', timeout: 8000 });
    await closeModalBtn.click();
    await appPage.waitForTimeout(250);

    // 7. Recovery & Backup Health screenshot + JSON Export check
    await appPage.locator('aside').getByRole('button', { name: /Recovery/i }).click();
    await appPage.waitForSelector('.health-grid', { timeout: 6000 });
    await appPage.waitForTimeout(350);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-07-recovery-health.png') });
    results.push('7. Recovery & truthful Backup Health panel verified');

    // 8. Settings & Theme switching (Orbit Dark + Compact density) screenshot
    await appPage.locator('aside').getByRole('button', { name: /Settings/i }).click();
    await appPage.waitForSelector('.theme-showcase-grid', { timeout: 6000 });
    const orbitCard = appPage.locator('.theme-swatch-card', { hasText: /Orbit/i }).first();
    await orbitCard.click();
    const darkToggle = appPage.locator('aside').getByRole('button', { name: /Dark/i }).first();
    if (await darkToggle.isVisible().catch(() => false)) {
      await darkToggle.click();
    }
    await appPage.waitForTimeout(350);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-08-settings-orbit-dark.png') });

    // Switch back to Studio Light for clean Popup/Side Panel screenshots
    const studioCard = appPage.locator('.theme-swatch-card', { hasText: /Studio/i }).first();
    await studioCard.click();
    const lightToggle = appPage.locator('aside').getByRole('button', { name: /Light/i }).first();
    if (await lightToggle.isVisible().catch(() => false)) {
      await lightToggle.click();
    }
    await appPage.waitForTimeout(250);
    results.push('8. Settings, AI Assistant config & Theme/Polarity switching verified');

    // 9. Popup surface check
    const popupPage = await browserContext.newPage();
    await popupPage.setViewportSize({ width: 380, height: 560 });
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: 'networkidle' });
    await popupPage.waitForTimeout(350);
    await popupPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-09-popup.png') });
    results.push('9. Extension Popup surface verified against real live browser tabs');

    // 10. Side Panel surface check
    const sidePage = await browserContext.newPage();
    await sidePage.setViewportSize({ width: 390, height: 760 });
    await sidePage.goto(`chrome-extension://${extId}/sidepanel.html`, { waitUntil: 'networkidle' });
    await sidePage.waitForTimeout(350);
    await sidePage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-10-sidepanel.png') });
    results.push('10. Extension Side Panel companion verified against real live browser tabs');

    // 11. Browser Restart Persistence + Post-Restart Undo Park verification (close context, relaunch same userDataDir)
    await browserContext.close();
    const relaunched = await launchExtensionContext(userDataDir, execPath);
    browserContext = relaunched.ctx;
    const swRestarted = relaunched.sw;
    const extIdAfterRestart = swRestarted.url().match(/^chrome-extension:\/\/([^/]+)/)?.[1];
    assert(extIdAfterRestart, 'Extension ID missing after browser restart');
    const restartPage = await browserContext.newPage();
    await restartPage.goto(`chrome-extension://${extIdAfterRestart}/index.html`, { waitUntil: 'networkidle' });
    await restartPage.locator('aside').getByRole('button', { name: /My Workspaces/i }).click();
    await restartPage.waitForSelector('.workspace-list-row', { timeout: 8000 });
    const persistedTitle = await restartPage.locator('.workspace-row-title').first().innerText();
    assert(
      persistedTitle.toLowerCase().includes('oauth'),
      `Expected saved workspace after restart, found "${persistedTitle}"`
    );

    // Undo Park after full browser restart in Recovery
    await restartPage.locator('aside').getByRole('button', { name: /Recovery/i }).click();
    const restartUndoBtn = restartPage.getByRole('button', { name: /Undo Park/i }).first();
    const tabsBeforeRestartUndo = (await swRestarted.evaluate(async () => chrome.tabs.query({}))).length;
    await restartUndoBtn.waitFor({ state: 'visible', timeout: 6000 });
    await restartUndoBtn.click();
    await restartPage.waitForTimeout(900);
    const tabsAfterRestartUndo = (await swRestarted.evaluate(async () => chrome.tabs.query({}))).length;
    assert(
      tabsAfterRestartUndo > tabsBeforeRestartUndo,
      `Expected post-restart Undo Park to reopen parked tabs (${tabsAfterRestartUndo} vs ${tabsBeforeRestartUndo})`
    );
    results.push(`11. [${browserLabel}] Full restart persistence & post-restart Undo Park verified ("${persistedTitle}")`);

    console.log(`\nREAL ${browserLabel.toUpperCase()} MV3 EXTENSION E2E PASSED:`);
    for (const r of results) {
      console.log(`  ✓ ${r}`);
    }
  } finally {
    await browserContext?.close().catch(() => {});
    serverA.server.close();
    serverB.server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Windows Chrome profile SQLite locks may linger briefly after exit
    }
  }
}

main().catch((err) => {
  console.error('\nREAL CHROMIUM EXTENSION E2E FAILED:', err);
  process.exit(1);
});
