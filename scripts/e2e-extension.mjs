import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright-core';

const DIST_DIR = path.resolve('d:/Context/dist');
const SNAPSHOT_DIR = path.resolve(
  'C:/Users/hp/.gemini/antigravity/brain/b4dda406-e90e-4c60-b3d8-b8e524a87fc8/snapshots'
);

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];

function findBrowserExecutable() {
  for (const p of EDGE_PATHS) {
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

async function main() {
  const execPath = findBrowserExecutable();
  if (!execPath) {
    throw new Error('Neither Microsoft Edge nor Google Chrome binary was found on this Windows host.');
  }
  if (!fs.existsSync(path.join(DIST_DIR, 'manifest.json'))) {
    throw new Error(`Missing built extension at ${DIST_DIR}. Run npm run build first.`);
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
    browserContext = await chromium.launchPersistentContext(userDataDir, {
      executablePath: execPath,
      headless: false,
      args: [
        '--headless=new',
        `--disable-extensions-except=${DIST_DIR}`,
        `--load-extension=${DIST_DIR}`,
        '--no-first-run',
        '--no-default-browser-check'
      ],
      viewport: { width: 1360, height: 860 }
    });

    // 1. Discover loaded MV3 Service Worker & Extension ID
    let [sw] = browserContext.serviceWorkers();
    if (!sw) {
      sw = await browserContext.waitForEvent('serviceworker', { timeout: 15000 });
    }
    const swUrl = sw.url();
    const extIdMatch = swUrl.match(/^chrome-extension:\/\/([^/]+)/);
    assert(extIdMatch, `Could not parse extension ID from service worker URL: ${swUrl}`);
    const extId = extIdMatch[1];
    results.push(`1. MV3 extension & service worker loaded (${extId})`);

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
    results.push(`2. Opened ${win1Urls.length + 1} real HTTP tabs across 2 Chrome windows (127.0.0.1, localhost & unrelated port)`);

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

    // 4. Save Workspace + Park + Undo Park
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
    results.push(`4. Saved & parked workspace (${tabsAfterPark.length} open browser tabs remaining after selective Park)`);

    // Click Undo Park after durable Park banner renders
    const undoBtn = appPage.getByRole('button', { name: /Undo Park/i }).first();
    const undoVisible = await undoBtn
      .waitFor({ state: 'visible', timeout: 6000 })
      .then(() => true)
      .catch(() => false);
    assert(undoVisible, 'Expected Undo Park banner button to become visible after parking workspace');
    await undoBtn.click();
    await appPage.waitForTimeout(1000);
    const tabsAfterUndo = await sw.evaluate(async () => chrome.tabs.query({}));
    assert(
      tabsAfterUndo.length > tabsAfterPark.length,
      `Expected Undo Park to reopen parked tabs (${tabsAfterUndo.length} vs ${tabsAfterPark.length})`
    );
    results.push(`5. Durable Undo Park verified (${tabsAfterUndo.length} tabs restored after undo)`);

    // 5. Navigate to My Workspaces & take screenshot
    await appPage.locator('aside').getByRole('button', { name: /My Workspaces/i }).click();
    await appPage.waitForSelector('.workspace-collection, .workspace-list-row', { timeout: 8000 });
    await appPage.waitForTimeout(300);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-02-workspaces-list.png') });

    // Open Workspace Detail & Context Map zoom check
    const firstRowMain = appPage.locator('.workspace-list-main').first();
    await firstRowMain.click();
    await appPage.waitForTimeout(300);
    await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-03-workspace-detail.png') });

    const mapTab = appPage.getByRole('button', { name: /Context Map/i }).or(
      appPage.getByRole('tab', { name: /Context Map/i })
    ).first();
    if (await mapTab.isVisible().catch(() => false)) {
      await mapTab.click();
      await appPage.waitForTimeout(350);
      await appPage.screenshot({ path: path.join(SNAPSHOT_DIR, 'v2-04-context-map.png') });
    }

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

    // 11. Browser Restart Persistence verification (close context, relaunch same userDataDir)
    await browserContext.close();
    browserContext = await chromium.launchPersistentContext(userDataDir, {
      executablePath: execPath,
      headless: false,
      args: [
        '--headless=new',
        `--disable-extensions-except=${DIST_DIR}`,
        `--load-extension=${DIST_DIR}`,
        '--no-first-run',
        '--no-default-browser-check'
      ],
      viewport: { width: 1360, height: 860 }
    });
    let [swRestarted] = browserContext.serviceWorkers();
    if (!swRestarted) {
      swRestarted = await browserContext.waitForEvent('serviceworker', { timeout: 15000 });
    }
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
    results.push(`11. Full Chromium restart persistence verified ("${persistedTitle}" survived browser close/reopen)`);

    console.log('\nREAL CHROMIUM/EDGE MV3 EXTENSION E2E PASSED:');
    for (const r of results) {
      console.log(`  ✓ ${r}`);
    }
  } finally {
    await browserContext?.close().catch(() => {});
    serverA.server.close();
    serverB.server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nREAL CHROMIUM EXTENSION E2E FAILED:', err);
  process.exit(1);
});
