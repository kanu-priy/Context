# 08 — Comprehensive QA, Reliability & Validation Plan

**Status:** Pre-Implementation Verification Specification *(Planned — Not Yet Executed)*  
**Coverage:** Functional, Reliability & MV3 Resilience, Scale & Performance (`50–500` tabs), UX & Accessibility

---

## 1. Measurable Release Quality Targets (Exit Gates)

No release candidate ships to beta/Web Store unless **100% of `P0` tests pass** and all quantitative targets below are measured on clean Chrome profiles:

| Quality Dimension | Target Metric | Verification Method |
| :--- | :--- | :--- |
| **Release Blocker Defects** | `0` open `P0` (data loss, silent tab mutation, crash, privacy leak); `<= 3` minor `P2` UI polish issues | Manual + Playwright E2E gate |
| **Live Discovery Completeness** | `100%` of accessible open tabs across `>= 3` windows discovered automatically without manual add | `FUNC-01`, `FUNC-02` |
| **Grouping Pipeline Latency** | `< 15ms` (50 tabs), `< 30ms` (100 tabs), `< 75ms` (250 tabs), `< 150ms` (500 tabs) | Vitest benchmark suite |
| **UI Initial Paint Latency** | Popup ready `< 80ms`; Side Panel & Full App interactive `< 250ms` | Chrome DevTools Performance trace |
| **Restoration Fidelity** | `> 99%` valid URLs restored cleanly with accurate order, pinned state, and zero silent data corruption | `FUNC-10`, `REL-06` |
| **Zero Silent Native Mutation** | `0` unexpected Chrome tab moves, closes, or native tab group edits unless explicitly requested | `FUNC-01`, `FUNC-10` |
| **WCAG 2.1 AA Contrast** | `>= 4.5:1` body text, `>= 3.0:1` UI/large across all `8` theme variants (`4 themes × 2 modes`) | Automated Axe / contrast audit |
| **Memory Budget (Idle SW / UI)** | Active Full App tab `< 120 MB` JS heap with `250` tabs loaded; `storage.session` `< 2 MB` at `500` tabs | Chrome Task Manager + DevTools Heap |

---

## 2. Functional Test Suite (`FUNC`)

| ID | Area & Title | Severity | Preconditions | Test Steps | Expected Result & Acceptance Criteria |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **FUNC-01** | **Initial Multi-Window Discovery** | `P0` | Fresh install; Chrome open with 25 tabs across 3 normal windows (`Window A`: 10 tabs, `B`: 8, `C`: 7). | 1. Complete Onboarding & grant permission.<br>2. Open Context Live Desk.<br>3. Inspect Chrome windows alongside Live Desk. | All 25 tabs appear automatically categorized by cluster/Unsorted across 3 window filters. Native Chrome tabs remain untouched in original windows/positions. |
| **FUNC-02** | **Multi-Signal Grouping & Anti-Domain-Only Check** | `P0` | Open 2 unrelated YouTube tabs (React Conf vs Pasta Recipe) + 2 related tabs (GitHub PR + localhost docs sharing topic `"oauth"`). | 1. Wait 1s for 350ms debounce.<br>2. Inspect AutoGroups and Unsorted.<br>3. Click *"Why grouped?"* pill. | Related GitHub PR + localhost/OAuth docs cluster together with clear human explanation (*"Shared topic: oauth..."*). Unrelated YouTube tabs do NOT falsely merge solely because both are `youtube.com`. |
| **FUNC-03** | **Unsorted Fallback & Visibility** | `P0` | Open 4 cohesive project tabs + 3 single unrelated random pages (`wikipedia.org`, `weather.com`, `bbc.com`). | 1. Inspect Live Desk.<br>2. Filter/scroll to Unsorted section. | Project tabs form a confident group (`>= 0.58`); the 3 singletons remain cleanly visible in **Unsorted**—zero hidden or dropped tabs. |
| **FUNC-04** | **Live Updates, SPA Navigation & Tab Close** | `P0` | Live Desk or Side Panel open beside active Chrome window. | 1. Open a new tab from a Search result.<br>2. Navigate an existing SPA tab (`history.pushState`).<br>3. Close 2 tabs.<br>4. Confirm Workspace snapshots separately. | New tab appears within `< 500ms`; SPA title/URL updates & re-evaluates group; closed tabs vanish from Live Desk immediately while existing saved Workspaces remain untouched. |
| **FUNC-05** | **User Corrections (Rename, Lock, Move, Merge, Split)** | `P0` | AutoGroup `"Docs & API"` exists with 5 tabs. | 1. Rename group to `"Payments Auth"`.<br>2. Click **Lock**.<br>3. Drag 1 tab from Unsorted into another group.<br>4. Merge 2 unlocked groups, then split 2 tabs out.<br>5. Open/navigate unrelated tabs to trigger regrouping. | Locked `"Payments Auth"` retains custom name and membership undisturbed; moved/split tabs obey user boundary without bouncing back. |
| **FUNC-06** | **Correction & Lock Survival Across Chrome Restart** | `P0` | Group `"Payments Auth"` renamed & locked with 4 open tabs. | 1. Fully quit Chrome (`Ctrl+Shift+Q`).<br>2. Relaunch Chrome with session restore.<br>3. Re-open Context Live Desk. | `chrome.storage.session` cleared on restart, yet SW re-hydrates `UserGroupingCorrection` from `chrome.storage.local` and displays locked `"Payments Auth"` cleanly restored. |
| **FUNC-07** | **Exclusions & Pause Discovery** | `P1` | Live tabs include `mail.google.com`. | 1. Exclude domain `mail.google.com`.<br>2. Toggle **Pause Discovery** ON.<br>3. Open 3 new Chrome tabs.<br>4. Toggle **Pause Discovery** OFF. | Excluded domain leaves topic groups immediately. While paused, banner shows discovery paused and the 3 new tabs do not ingest; upon resuming, reconciliation catches all 3 within `< 300ms`. |
| **FUNC-08** | **Flexible Save + Separation + Context Notes** | `P0` | Live Desk shows 3 AutoGroups. | 1. Select 2 groups -> Click **Save as Workspace**.<br>2. Fill *"Where I left off"* and *"Next step"* notes.<br>3. Save.<br>4. Close 4 live tabs in Chrome. | 1 Workspace created with 2 Threads + exact `SavedTabSnapshot`s + Initial Checkpoint + preserved Context Notes. Closing live tabs later does NOT delete or shrink the saved Workspace. |
| **FUNC-09** | **Threads, Manual Checkpoints & Checkpoint Diff** | `P1` | Existing Workspace has 2 Threads & Checkpoint A. | 1. Move a tab between Threads in Studio.<br>2. Add a tab from Live Desk & edit *"Next step"*.<br>3. Click **Save Checkpoint** (Checkpoint B).<br>4. Open Checkpoint Compare (`A` vs `B`). | Diff clearly displays `+1 Added`, `-0 Removed`, tab Thread move, and exact old-vs-new *"Next step"* text diff. Rolling back to A preserves pre-rollback safety Checkpoint. |
| **FUNC-10** | **Controlled Restoration & Optional Native Tab Groups** | `P0` | Saved Workspace has 12 tabs across 2 Threads; 2 of those URLs are already open in Window 1. | 1. Click **Resume Workspace**.<br>2. Observe Resumption Brief.<br>3. Choose `New Window` + `Skip open duplicates (Missing Only)` + check `Group in Chrome Tab Groups`.<br>4. Execute Restore. | New window opens 10 missing tabs cleanly (2 already-open duplicates skipped); Chrome native tab groups match the 2 Thread names cleanly without altering Window 1. |
| **FUNC-11** | **Global Search (`Cmd/Ctrl+K`)** | `P1` | Multiple Live Tabs, 5 Workspaces, distinctive phrase `"pkce-callback-fix"` in one Workspace's *"Next step"*. | 1. Press `Cmd/Ctrl+K`.<br>2. Type `"pkce-callback"`.<br>3. Press `Enter` on result; repeat searching a live tab title. | Searching note phrase finds exact Workspace & jumps to Details; selecting a Live Tab focuses its Chrome window and activates that tab directly. |
| **FUNC-12** | **Soft-Delete Recovery & JSON Backup Round-Trip** | `P0` | 3 saved Workspaces with Threads, Notes, & Checkpoints. | 1. Delete Workspace #1 (Verify Recovery record).<br>2. Export `.context-backup.json`.<br>3. Clear/reset or test on clean profile and Import JSON.<br>4. Undo delete from Recovery Center. | Export + Import restores every Workspace, Thread, SavedTab, ContextNote, Checkpoint, and Correction rule losslessly; Undo recovers deleted Workspace completely. |
| **FUNC-13** | **All 4 Themes × Light/Dark Variants** | `P1` | Settings / Header Theme controls accessible across Popup, Side Panel, Full App. | 1. Cycle through `Studio`, `Orbit`, `Greenhouse`, `Archive` in both `Light` and `Dark`.<br>2. Reload page while in `Archive Dark`. | All 3 UI surfaces stay synced; reload renders `Archive Dark` immediately with zero white FOUC flash. |

---

## 3. Reliability & Resilience Test Suite (`REL`)

| ID | Scenario | Severity | Preconditions | Steps | Expected Result & Acceptance Criteria |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **REL-01** | **MV3 Service Worker Hibernation Wake & Sync** | `P0` | Extension active; wait until Chrome suspends idle SW (`chrome://serviceworker-internals` -> `Stop`). | 1. While SW is stopped, open 3 tabs, move 1 tab, close 1 tab.<br>2. Click Context Popup / wake SW. | Top-level synchronous listeners wake SW cleanly; startup reconciliation matches live Chrome tabs 1:1 with zero ghost/stale IDs. |
| **REL-02** | **Rapid Burst Opening & Closing (20+ Tabs)** | `P0` | Browser idle. | 1. Run test helper opening 25 tabs across 2 windows in `< 1s`, then close 12 rapidly while navigating 5. | `1200ms` maxWait prevents infinite debounce starvation; zero `Uncaught Error: No tab with id`; final inventory matches exact remaining 13 tabs. |
| **REL-03** | **Cross-Window Drag & Prerender Tab Swap (`onReplaced`)** | `P1` | 2 Chrome windows open. | 1. Drag a locked/pinned tab from Window 1 to Window 2 (`onDetached`/`onAttached`).<br>2. Trigger instant prerender navigation (`onReplaced`). | Session inventory updates `windowId`/`chromeTabId` seamlessly without creating duplicate cards or losing user group pin. |
| **REL-04** | **Unexpected Crash / Rolling Recovery Capture** | `P0` | 15 live tabs open; rolling recovery alarm active (`60s`). | 1. Confirm rolling slot persisted.<br>2. Simulate abrupt browser crash (`SIGKILL` / kill Chromium process without normal close).<br>3. Relaunch & open Recovery Center. | Context surfaces the pre-crash rolling snapshot cleanly in Recovery Center with 1-click *Restore to New Workspace* or *Reopen Tabs*. |
| **REL-05** | **Restricted URLs & Incognito Strict Boundary** | `P0` | Open `chrome://settings`, `chrome://extensions`, Chrome Web Store tab, AND an Incognito window (with default `incognitoOptIn = false`). | 1. Open Live Desk & Side Panel.<br>2. Enable Chrome *"Allow in incognito"*, keep Context's toggle OFF -> check Live Desk.<br>3. Turn Context's Incognito opt-in ON -> verify Incognito badge, then turn OFF. | `chrome://` tabs appear cleanly flagged as restricted without breaking grouping; Incognito tabs are completely invisible while `incognitoOptIn === false` and instantly purged when toggled back OFF. |
| **REL-06** | **Partial / Restricted URL Restore Failure Safety** | `P1` | Workspace contains 10 valid HTTPS tabs + 1 malformed/restricted URL. | 1. Execute Restore Workspace. | All 10 valid URLs open cleanly; Context never aborts mid-batch, logs the 1 unopenable URL into `RestoreOperation.failedUrls`, and offers `Copy Failed URL` to the user. |
| **REL-07** | **Zero Host / History / DOM Access Verification** | `P0` | Built extension `dist/manifest.json` and bundle. | 1. Inspect `manifest.json` & grep `dist/` for `chrome.history`, `content_scripts`, `<all_urls>`, `fetch(`. | Zero unauthorized permissions, zero history reads, zero content script injections, zero unexpected network calls verified in DevTools Network monitor. |

---

## 4. Performance & Scale Benchmark Suite (`PERF`)

*All scale benchmarks run on deterministic synthetic + real Playwright fixtures and measure both SW grouping throughput and UI frame smoothness:*

| ID | Scale Tier | Severity | Dataset / Workload | Acceptance Benchmark |
| :--- | :--- | :---: | :--- | :--- |
| **PERF-01** | **Baseline (50 Tabs)** | `P1` | 50 tabs across 3 windows, 6 topic domains, 10 singletons | Full re-cluster `< 15 ms`; incremental tab update `< 10 ms`; Popup open `< 80 ms`. |
| **PERF-02** | **Heavy Daily (100 Tabs)** | `P0` | 100 tabs across 4 windows + active SPA navigations | Full re-cluster `< 30 ms`; incremental `< 15 ms`; zero dropped UI frames (`>= 55 fps` scroll). |
| **PERF-03** | **Power Tab Hoarder (250 Tabs)** | `P1` | 250 tabs across 6 windows + 20 locked rules | Full re-cluster `< 75 ms`; `chrome.storage.session` payload `< 1 MB`; Full App heap `< 120 MB`. |
| **PERF-04** | **Extreme Ceiling (500 Tabs)** | `P1` | 500 tabs synthetic stress test + rapid burst of 30 `onUpdated` events | Full re-cluster `< 150 ms` (never hits 250ms timeout fallback in normal runs; if triggered artificially, gracefully routes to Unsorted with zero tab loss); `storage.session` `< 2 MB`. |
| **PERF-05** | **Large Library & Checkpoint History** | `P1` | `120` Workspaces, `3,500` SavedTabs, `50` Checkpoints on 1 active Workspace | Global Search (`Cmd/Ctrl+K`) returns results `< 40 ms`; Workspace Library scroll virtualized (`>= 55 fps`); Checkpoint Diff A vs B computes `< 50 ms`. |

---

## 5. UX, Responsive & Accessibility Test Suite (`A11Y`)

| ID | Category | Severity | Test Steps | Expected Result & Acceptance Criteria |
| :--- | :--- | :---: | :--- | :--- |
| **A11Y-01** | **Keyboard-Only Full Flow** | `P0` | Unplug/ignore mouse. Navigate Onboarding -> Live Desk -> Move tab between groups via keyboard menu -> Save Workspace modal -> Search (`Cmd/Ctrl+K`) -> Context Map Accessible Tree toggle. | 100% of core journeys operable with Tab / Shift+Tab / Arrows / Enter / Esc; visible focus ring on every control; zero keyboard traps. |
| **A11Y-02** | **Contrast Compliance (`8` Theme Variants)** | `P0` | Run automated Axe-core + contrast checker across `Live Desk`, `Workspace Details`, `Recovery`, and `Settings` in all 4 themes × Light & Dark. | Zero critical contrast violations; all text `>= 4.5:1`, badges/borders/buttons `>= 3.0:1`. |
| **A11Y-03** | **Reduced Motion Parity** | `P1` | Enable OS `prefers-reduced-motion: reduce` (then repeat using Context Settings `Motion: Reduced`). Trigger tab moves, modal open/close, theme swap, and Context Map filter. | Zero sliding `layoutId` flights or ambient floating loops; transitions resolve via clean `<= 120ms` opacity fades or instant swap. |
| **A11Y-04** | **Multi-Surface Responsive Layout** | `P1` | Inspect Popup (`400×560`), Side Panel dragged to `320px` & `420px`, and Full App resized from `768px` to `1440px`. | Zero horizontal page scrollbars, zero truncated primary CTAs, zero overlapping floating save bars. |
| **A11Y-05** | **Screen Reader Live Announcements** | `P2` | Inspect ARIA attributes & NVDA/ChromeVox readout when Save completes, Restore runs, and grouping updates. | Non-intrusive `aria-live="polite"` status region summarizes updates without interrupting form typing inside *"Where I left off"*. |
