# Context — Complete Guide to Implemented Features & End-to-End User Flows

> **Tagline:** *Come back to your work, not just your tabs.*  
> **Version:** `1.0.0` (Chrome Manifest V3 Extension + Vite Web Preview)  
> **Document Purpose:** Single authoritative reference of everything currently implemented and verified in Context (`d:\Context`), written as clear modules and step-by-step user flows.

---

## 1. High-Level Product Architecture & Surfaces

Context runs as a **100% local-first** React 19 + TypeScript + Chrome Manifest V3 application with zero external backend and zero automatic webpage scraping. All core workflows operate completely offline without an account or AI key.

| Surface | Entry File / Source | Shortcut / How to Open | Primary Purpose |
| :--- | :--- | :--- | :--- |
| **Full Workspace Studio App** | `index.html` ([App.tsx](file:///d:/Context/src/app/App.tsx)) | Extension dashboard or `http://localhost:5173/?view=current_tabs` | Full-screen **Current Tabs (Live Desk)**, **My Workspaces**, **Recovery**, **Settings**, and global **Command Palette** (`Ctrl+K`). |
| **Toolbar Popup** | `popup.html` ([PopupApp.tsx](file:///d:/Context/src/popup/PopupApp.tsx)) | Toolbar click or `Ctrl+Shift+K` (`Cmd+Shift+K` on Mac) | Fast `360px` view to inspect top detected tab group, Quick Save / **Park & close**, Undo Park, or 1-click resume recent workspaces. |
| **Chrome Side Panel** | `sidepanel.html` ([SidePanelApp.tsx](file:///d:/Context/src/sidepanel/SidePanelApp.tsx)) | Sidebar panel toggle or `Ctrl+Shift+L` (`Cmd+Shift+L` on Mac) | Docked side-by-side companion showing live tab clusters, tab lock/focus controls, quick add to pinned workspace, live drift status, and inline **Resumption Brief** notes. |
| **Product Showcase Landing** | `landing.html` ([LandingPage.tsx](file:///d:/Context/src/landing/LandingPage.tsx)) | `http://localhost:5173/` or `landing.html` | Interactive showcase with live before/after workflow demo, theme palette cycling, and direct launch into preview workspace views. |
| **MV3 Background Service Worker** | [src/background/index.ts](file:///d:/Context/src/background/index.ts) | Always event-driven in background | Dual-threshold debounced live tab inventory (`350ms` quiet / `1200ms` maxWait), toolbar tab count badge, ephemeral `chrome.storage.session` cache, 2-minute rolling crash-guard snapshots (`chrome.alarms`), and startup interrupted-restore detection. |

### Reliability Guardrails Across All Surfaces
- **Per-Surface Fault Isolation ([ErrorBoundary.tsx](file:///d:/Context/src/app/components/ErrorBoundary.tsx)):** Full App, Popup, and Side Panel are wrapped cleanly so an unexpected UI error offers **Recover view** and **Export Emergency Backup JSON** without losing local workspaces.
- **Strict Dual Persistence ([storageService.ts](file:///d:/Context/src/storage/storageService.ts), [indexedDbClient.ts](file:///d:/Context/src/storage/indexedDbClient.ts), [schema.ts](file:///d:/Context/src/storage/schema.ts)):** Serialized `chrome.storage.local` writes paired with an IndexedDB (`ContextVaultDB`) mirror, schema migration (`CURRENT_SCHEMA_VERSION = 2`), strict runtime sanitization, cross-tab `BroadcastChannel` + `chrome.storage.onChanged` live sync, and safe startup lock if storage cannot be read.
- **Theme Boot Engine ([theme-boot.js](file:///d:/Context/public/theme-boot.js), [tokens.css](file:///d:/Context/src/app/styles/tokens.css), [global.css](file:///d:/Context/src/app/styles/global.css)):** Zero-flash initial boot across 4 distinct visual palettes (**Studio**, **Orbit**, **Greenhouse**, **Archive**) × Light/Dark modes + **Comfortable/Compact** UI density.

---

## 2. Master End-to-End User Flow Overview

```text
  [1. Install / Launch]
           |
           v
  [2. Automatic Live Desk] <--- Real-time browser tab/window sync (non-destructive)
     |-- Multi-signal topic clusters (with confidence + reasons)
     |-- Unsorted tabs (+ optional AI rescue / deterministic grouping)
     |-- Controls: Rename, Lock, Split, Merge, Exclude tab/domain, Group in Chrome
           |
           v
  [3. Save or Park Workspace]
     |-- Name + "Where I left off" + "Next step" (auto-prefilled or Draft with AI)
     |-- Save 1 group, All groups as Threads, Selected tabs, or Add to existing workspace
     |-- Optional: Park & close saved tabs ---> [Durable Park Record] ---> [Undo Park]
           |
           v
  [4. Work Later in My Workspaces]
     |-- Library: Search, Status filters (Active/Paused/Completed/Archived), Live Drift pill
     |-- Detail Views: Overview | Threads | Studio | Checkpoints + Diff
           |
           v
  [5. Resume Task (Safely & Group-Preserving)]
     |-- Preflight Inspection + Evidence-backed Re-entry Brief (AI or Local Deterministic)
     |-- Choose Strategy: Preserve saved grouping (Chrome Tab Groups) / Plain tabs / Original windows
     |-- Choose Duplicate Handling: Separate copies / Skip open / Re-assemble + Per-tab override
     |-- Journaled execution -> Thread Verification Report / Partial Retry / Interrupted Crash Recovery
```

---

## 3. Detailed Step-by-Step Implemented User Flows

### Flow 1 — Installation, Onboarding & Preview vs. Extension Mode
**Where:** [LandingPage.tsx](file:///d:/Context/src/landing/LandingPage.tsx), [OnboardingPage.tsx](file:///d:/Context/src/app/pages/OnboardingPage.tsx)

1. **First Launch (Extension Mode):**
   - On install (`chrome.runtime.onInstalled`), the background worker ensures the 2-minute crash-guard alarm is registered and opens Context if onboarding is incomplete.
   - `OnboardingPage` introduces the 3-step workflow (*Automatic discovery*, *Intentional workspace capture*, *Checkpoints & safe recovery*), lets the user preview the 4 palettes (**Studio**, **Orbit**, **Greenhouse**, **Archive**), and explains why **Tabs** and **Local Storage** access are needed (local only, no page scraping, no history harvesting).
   - Clicking **Allow tab access & continue** completes onboarding and opens **Live Desk**. Clicking **Skip for now** also enters Context safely without forcing permissions first.
2. **Preview Mode (Web App via Vite `npm run dev`):**
   - Opening `http://localhost:5173/` renders the editorial **Landing Page** with an interactive before/after workflow demo.
   - Entering the app or opening `http://localhost:5173/?view=current_tabs` switches into **Preview mode**, clearly labeled in the sidebar badge and Live Desk header as simulated multi-window data (`src/browser/demoData.ts`) because real `chrome.tabs` APIs only exist inside Chrome/Edge.

---

### Flow 2 — Automatic Live Tab Discovery & Grouping (`Live Desk` / `Current Tabs`)
**Where:** [CurrentTabsPage.tsx](file:///d:/Context/src/app/pages/CurrentTabsPage.tsx), [AutoGroupCard.tsx](file:///d:/Context/src/app/components/AutoGroupCard.tsx), [similarity.ts](file:///d:/Context/src/grouping/similarity.ts), [chromeClient.ts](file:///d:/Context/src/browser/chromeClient.ts)

1. **Automatic Multi-Window Discovery:**
   - Without manually adding tabs, Context queries every normal browser window via `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })`.
   - Subscriptions (`tabs.onCreated`, `onUpdated`, `onMoved`, `onRemoved`, `onActivated`, `windows.onCreated`, `windows.onRemoved`) debounce updates (`350ms` quiet / `1200ms` max wait) and keep the Live Desk updated automatically.
   - Internal/restricted browser pages (`chrome://`, `edge://`, `about:`) are filtered out into a collapsible **Show restricted & excluded tabs** footer so they never clutter work clusters.
2. **Explainable Deterministic Grouping:**
   - Open tabs are tokenized across page titles, URL paths, entity keys (`ticket:ENG-412`, `repo:owner/repo`, `local:<port>`, `preview:<host>`, `gdoc:<id>`, `figma:<id>`), workflow rules (`technical docs & debugging`, `AI assistants & prompting`, `coding practice & DSA`, `design & docs authoring`, `travel & trip planning`, etc.), parent-tab opener chains (`openerTabId`), window proximity, and existing Workspace affinity.
   - Generic portals (`github.com`, `youtube.com`, `google.com`, etc.) are prevented from dumping unrelated tabs into one giant bucket solely by domain.
   - Each card shows its auto-generated title, tab count, confidence pill (`High` / `Medium`), and a concise **plain-English reason**.
3. **Contextual Inspector & Group Controls:**
   - Clicking **Inspect** opens the collapsible side **Group Inspector**, showing why tabs belong together, matching signal tags, browser windows spanned, and any related saved Workspace.
   - Clicking `···` opens secondary actions: **Split**, **Merge into...**, **Group in Chrome** (explicitly creates/applies native Chrome Tab Groups when requested—never silently), **Select group tabs**, **Dismiss group**, **Rename** (also via pencil icon), and **Exclude domain**.
   - **Lock / Unlock:** Clicking **Lock** pins a manual group structure and persists across browser restarts (`GroupCorrections`), preventing auto-regrouping from breaking it.
   - Per-tab row controls let you check tabs, **Move** a tab to another group, or exclude an individual tab URL (`excludeTab`).
   - **Undo edit** reverses the last rename, lock, split, merge, reassign, exclude, or dismiss correction.
   - Toggle between **Topic Groups** and **By Window**, **Pause / Resume discovery**, or manually click refresh to reconcile.
4. **Unsorted Handling & Smart Rescue:**
   - Ambiguous or standalone tabs always stay visible under **Unsorted** (never dropped).
   - A **SuggestionBanner** offers **Organize N tabs** (with **Apply All** / **Apply** / **Skip** / **Dismiss**). When `>= 4` unsorted tabs exist and an AI provider is enabled in Settings, Context upgrades suggestions via `suggestUnsortedClusters` (always validating returned IDs against real unsorted tabs and falling back deterministically if unavailable).

---

### Flow 3 — Saving Workspaces, Drafting Notes & Park / Undo Park
**Where:** [SaveWorkspaceModal.tsx](file:///d:/Context/src/app/components/SaveWorkspaceModal.tsx), [workspaceService.ts](file:///d:/Context/src/workspace/workspaceService.ts), [aiService.ts](file:///d:/Context/src/ai/aiService.ts)

1. **Open Save Flow:**
   - Save a single cluster (**Save group →**), save all detected groups as multi-thread Streams (**Save all groups (N)**), or check specific tabs across windows and click **Save as workspace (N)**.
2. **Choose Destination:**
   - Create a **New workspace** or switch to **Add to existing workspace**.
3. **Draft Context Intentionally:**
   - Context immediately prefills editable **Name**, **Where I left off**, and **Next step** deterministically using open tab titles/entities (`buildDeterministicCaptureDraft`).
   - Optional **Draft with AI** button sends sanitized tab metadata (only if an AI provider is configured/consented) to improve those suggestions—never overwriting fields you already edited.
4. **Save vs. Park & Close:**
   - Clicking **Save workspace** commits the Workspace, preserves Thread groups, creates an initial immutable `WorkspaceCheckpoint`, and leaves your open tabs untouched.
   - Checking **Park & close saved tabs**:
     1. Commits the workspace + checkpoint first.
     2. Persists a durable `ParkOperation` record (saving URLs, titles, pinned flags, window IDs, and tab positions).
     3. Verifies persistence succeeded, and **only then** closes the selected tabs cleanly (never touching unrelated tabs/windows).
5. **Idempotent Undo Park:**
   - Immediately after parking, an info banner in Live Desk, Workspaces, or Popup shows **Undo Park** (also stored in **Recovery → Parked Session Undo History** across browser restarts).
   - Clicking **Undo Park** prevents double-firing (`activeUndoParks`), skips tabs already open elsewhere so no unwanted duplicates spawn, and reopens the closed tabs in order (creating a clean replacement window if the original window was closed) while preserving pinned states.

---

### Flow 4 — Workspace Library, Workspace Detail & Management (`My Workspaces`)
**Where:** [WorkspacesPage.tsx](file:///d:/Context/src/app/pages/WorkspacesPage.tsx), [WorkspaceDetailPage.tsx](file:///d:/Context/src/app/pages/WorkspaceDetailPage.tsx), [WorkspaceSubViews.tsx](file:///d:/Context/src/app/components/WorkspaceSubViews.tsx), [driftDetector.ts](file:///d:/Context/src/workspace/driftDetector.ts), [checkpointDiff.ts](file:///d:/Context/src/workspace/checkpointDiff.ts)

1. **Workspace Library (`My Workspaces`):**
   - Search across workspace titles, brief notes, next steps, and saved URLs.
   - Filter by status (**All**, **Active**, **Paused**, **Completed**, **Archived**) and sort by **Recent** or **A–Z** (pinned workspaces stay first).
   - Each entry displays live drift (`computeWorkspaceDrift`): how many saved tabs are open now, whether new related live tabs were spawned in other windows, plus inline **+ Fold N drifted tabs** and **Resume** actions.
2. **Workspace Detail Tabs (`Overview`, `Threads`, `Studio`, `Checkpoints`):**
   - **Overview:** Edit workspace name, explicit lifecycle status (`active`, `paused`, `completed`, `archived`), pin toggle, **Where I left off** & **Next step** notes, review progress bar & per-tab completion checkboxes (`done`), open individual tabs cleanly, copy a formatted Markdown handoff brief (**Copy brief**), add open tabs, or soft-delete.
   - **Threads:** Create new sub-streams, reassign saved tabs across threads, **Resume thread** independently, or **Promote thread to its own Workspace**.
   - **Studio:** Focused split-pane editor—left drawer lists live browser tabs not yet in the workspace for 1-click addition into a target thread; right controls allow **Clean Duplicates** and **Save Checkpoint** with custom labels.
   - **Checkpoints & Diff Viewer:** Immutable timeline of saved checkpoints (`initial`, `manual`, `pre_restore`, `auto_interval`). Compare any checkpoint against the current workspace (`computeCheckpointDiff`: added tabs, removed tabs, note/next-step changes) or restore a historical snapshot (always taking a pre-restore safety checkpoint first).
   *(Note: Spatial Context Map visualization is preserved in source as deferred post-v1.0.0 and removed from the v1.0.0 UI.)*

---

### Flow 5 — Re-Entry Brief & Group-Preserving Task Restoration (`Resume Task`)
**Where:** [ResumeTaskModal.tsx](file:///d:/Context/src/app/components/ResumeTaskModal.tsx), [restoreService.ts](file:///d:/Context/src/workspace/restoreService.ts), [aiService.ts](file:///d:/Context/src/ai/aiService.ts)

1. **Launch Entry Points:**
   - Click **Resume** from the Workspace Library, Workspace Detail header (including **Resume remaining (N)** when some tabs are already checked done), **Resume thread** inside Threads, Popup, or Command Palette (`Ctrl+K`).
2. **Preflight & Evidence-Backed Re-Entry Brief:**
   - Context inspects currently open tabs across Chrome windows without modifying anything (`inspectRestorePreflight`).
   - Top **Re-entry Brief** strip summarizes: **Where you stopped**, **What changed** (checkpoint delta + live drift + activity), **Still pending**, and **Suggested next action**, with verified evidence badges and **Regenerate** / **Dismiss**. (Runs AI if configured and consented with strict citation validation, or falls back immediately to `buildDeterministicReentryBrief`).
3. **Checkpoint, Thread & Tab Selection:**
   - Choose which checkpoint to restore from (defaults to latest), filter/search saved tabs, check/uncheck individual tabs or whole threads, and optionally check newly detected related live tabs (`New related tabs detected`) without mutating historical snapshots.
   - Unsafe schemes (e.g., `javascript:`, `data:`) are flagged and blocked by `validateSafeUrl`.
4. **Duplicate Detection & Grouping Strategy:**
   - **All Already Open Guard:** If every selected tab is already open in Chrome, Context avoids spawning a redundant window and offers **Focus existing task tabs** or **Open separate copy anyway**.
   - **Grouping Strategy:**
     1. **Preserve saved grouping (Default):** Creates a clean new browser window and rebuilds each saved Thread as a named, colored native **Chrome Tab Group**, keeping pinned tabs ordered cleanly first.
     2. **Plain tabs:** Opens selected tabs in order in one new window without Chrome Tab Groups.
     3. **Original windows:** Recreates saved multi-window layout using `windowGroupIndex` without overwriting existing browser windows.
   - **Duplicate Policy:** Choose **Open separate copies** (recommended isolation), **Skip already open**, or **Re-assemble** (gather matching open tabs + open missing ones), with per-tab **Open copy / Skip / Show existing tab** overrides.
5. **Journaled Execution, Verification & Crash Recovery:**
   - Context persists a `RestoreRun` record (`plannedTabIds`, `createdTabIds`, `skippedTabIds`, `failedTabs`, `targetWindowIds`) before and after opening tabs.
   - Users see live progress (`N of M tabs opened`) and can click **Stop** at any time (already opened tabs remain open safely).
   - Completion displays per-tab success/failures, **Retry failed tabs**, and a **Thread & Tab Group Verification Report** confirming Chrome `tabGroups` IDs and tab counts (or explaining gracefully if native `tabGroups` permission was unavailable while keeping saved Thread metadata intact).
   - If Chrome or the service worker closes mid-restore, startup marks the run `interrupted` and displays a top **Interrupted task restoration — Resume remaining** recovery banner across sessions.

---

### Flow 6 — Toolbar Popup & Docked Chrome Side Panel
**Where:** [PopupApp.tsx](file:///d:/Context/src/popup/PopupApp.tsx), [SidePanelApp.tsx](file:///d:/Context/src/sidepanel/SidePanelApp.tsx)

1. **Toolbar Popup (`Ctrl+Shift+K` / `Cmd+Shift+K`):**
   - **Current tab:** Shows the highest-confidence active cluster (or focused tabs summary), 1-click **Quick Save / Park** form (with deterministic prefill + AI draft button + **Park & close** toggle), Undo Park banner if a recent park occurred, and quick open buttons for Side Panel & Full Workspace App.
   - **Workspaces tab:** Lists recent Workspaces with 1-click **Resume** (runs `restoreWorkspace` cleanly without closing unrelated windows).
   - Header includes quick Light/Dark theme switch.
2. **Docked Side Panel (`Ctrl+Shift+L` / `Cmd+Shift+L`):**
   - **Live view:** Syncs live across Chrome tab events and cross-surface `BroadcastChannel`, displays grouped tabs beside active browsing, lets users click tabs to focus them, **Lock/Unlock** clusters inline, or add a cluster's tabs to a pinned workspace.
   - **Brief view:** Select any Workspace as pinned companion, edit **Where I left off** and **Next step** directly while working, see real-time **Live Drift** (`openMatches` + `newRelatedTabs`) with **+ Fold drifted tabs**, or click **Resume**.

---

### Flow 7 — Global Search & Command Palette (`Ctrl+K`)
**Where:** [CommandPalette.tsx](file:///d:/Context/src/app/components/CommandPalette.tsx)

1. Open via `Ctrl+K` / `Cmd+K` or the sidebar **Search...** button.
2. Filter across 5 scopes: **All**, **Workspaces**, **Live**, **Notes**, **Actions**.
3. Navigate with arrow keys (`↑` / `↓`), `Enter` to run, `Esc` to close:
   - Jump directly into any Workspace or its Resumption Brief note,
   - Focus any live open browser tab across windows via `focusLiveChromeTab`,
   - Trigger page navigation, **Resume** workspace preflight, toggle theme polarity, or cycle Studio palettes.

---

### Flow 8 — Recovery Vault, Crash Guard & Truthful Backup Health (`Recovery`)
**Where:** [RecoveryPage.tsx](file:///d:/Context/src/app/pages/RecoveryPage.tsx), [storageService.ts](file:///d:/Context/src/storage/storageService.ts)

1. **Storage & Backup Health Panel:**
   - Displays truthful separation across:
     - IndexedDB (`ContextVaultDB`) mirror + `chrome.storage.local` persistence + storage quota usage (`navigator.storage.estimate`),
     - Last rolling crash snapshot timestamp,
     - **Last portable JSON export timestamp** (never displays a green "backed up" status if only local browser storage exists),
     - Storage integrity warnings if any write or quota error occurred.
2. **Rolling Crash Guard & Manual Snapshots:**
   - Background `chrome.alarms` captures rolling non-incognito snapshots every 2 minutes when tab counts change (`captureRollingCrashGuard`), plus manual **Snapshot Live Session**.
   - Restore any snapshot into a new Workspace or inspect its saved tab list.
3. **Deleted Workspaces Bin & Park Undo History:**
   - Soft-deleted workspaces remain recoverable for **30 days** (`deleted_workspace` records).
   - Durable `ParkOperation` history lets users trigger **Undo Park** even days or restarts later.
4. **Portable JSON Backup Export & Import:**
   - **Export Backup** downloads a versioned `context-backup-YYYY-MM-DD.json` file and records `lastPortableExportAt`.
   - Import supports **Merge** (adds/updates safely) or **Replace** (validates schema via `migrateAndValidateStore` first and creates a pre-replacement local backup snapshot before overwriting).

---

### Flow 9 — Settings, Visual Studio Themes, Privacy & Optional AI
**Where:** [SettingsPage.tsx](file:///d:/Context/src/app/pages/SettingsPage.tsx), [privacyFilter.ts](file:///d:/Context/src/ai/privacyFilter.ts), [aiProvider.ts](file:///d:/Context/src/ai/aiProvider.ts), [validation.ts](file:///d:/Context/src/ai/validation.ts)

1. **Visual Themes & Accessibility:**
   - Pick from 4 complete themes (**Studio**, **Orbit**, **Greenhouse**, **Archive**) × **Light / Dark / System** mode.
   - Switch **UI Density** (**Comfortable** vs **Compact**) and **Motion** (**System / Full / Reduced**).
2. **Discovery, Restore & Privacy Controls:**
   - Toggle **Pause automatic discovery**, **Incognito spanning opt-in** (disabled by default; never included in rolling crash snapshots or AI calls), and **Show Context extension tab in Live Desk**.
   - Set default restore layout (`New window` vs `Current window`), skip duplicates preference, delete confirmation, and auto-checkpoint retention.
   - Manage **Excluded Domains** and **Excluded Individual Tab URLs** (adds/removes cleanly).
   - **Reset / Delete All Local Data** with explicit confirmation dialog.
3. **Optional Privacy-First AI Configuration (`Disabled` by default):**
   - Choose `disabled` (zero inference), `chrome_builtin` (on-device `LanguageModel` API), `local_ollama` (`http://localhost:11434`), `byo_openai`, or `byo_gemini`.
   - Connecting Ollama or cloud APIs requests only narrow `optional_host_permissions` (`chrome.permissions.request`) and requires an explicit **External Transmission Consent** toggle for cloud models.
   - Built-in **Test Connection** runs a live capability & schema test (`runStructuredAiPrompt`).
   - **Privacy Filter (`privacyFilter.ts`):** Drops incognito, restricted, excluded-domain, and excluded-URL tabs; redacts query parameters (`token`, `auth`, `code`, `key`, `secret`, `session`, `sig`, `password`, `oauth`, `jwt`, `cookie`, `email`, `user`), credentials, and `#fragments` before any prompt leaves Context.
   - **Validation (`validation.ts`):** Rejects unknown cited `sourceId` values and falls back safely to local deterministic logic on timeout or invalid JSON.

---

## 4. Current Verification & Ship Status

| Check / Deliverable | Scope & Result |
| :--- | :--- |
| **TypeScript Check** (`npm run typecheck`) | `tsc --noEmit` — passes (`0` errors) |
| **ESLint** (`npm run lint`) | `eslint src` — passes (`0` errors, `0` warnings) |
| **Automated Vitest Suites** (`npm test`) | `10` test files / `43` tests passing (`appFlows`, `blueprintV2Features`, `discoveryAndScale` @ 300 tabs, `driftAndReassemble`, `grouping`, `popup`, `releaseFeatures` @ 50/100/250/500 tabs & 50 workspaces/25 checkpoints, `restoreService`, `resumeTaskSpec`, `urlAndSchema`) |
| **Real Browser MV3 E2E** (`npm run test:e2e`) | `11 / 11` steps passing in real Microsoft Edge MV3 runtime ([scripts/e2e-extension.mjs](file:///d:/Context/scripts/e2e-extension.mjs)): 2-window multi-origin discovery, Park & Undo Park, native `chrome.tabGroups` restoration & verification report, Backup Health, Settings/Theme switching, Popup, Side Panel, computed layout padding checks, and full Chromium restart persistence |
| **Production Build & Package** | `npm run build` compiles to [dist](file:///d:/Context/dist) + packaged archive [context-extension-v1.0.0.zip](file:///d:/Context/context-extension-v1.0.0.zip) |
| **GitHub Repository** | Synced cleanly on `main` (`https://github.com/kanu-priy/Context.git`) |
