# 07 — Technical & Engineering Implementation Plan

**Status:** Implementation-Ready Engineering Specification  
**Target Stack:** React 19 + TypeScript + Chrome Manifest V3 + Chrome Tabs/Windows/TabGroups/SidePanel APIs + `chrome.storage` (`session`/`local`) + IndexedDB + Tailwind CSS + Motion (`motion/react`) + Vite  
**Zero Backend:** 100% local execution; zero servers, databases, accounts, or external API calls.

---

## 1. Recommended Technical Architecture & Stack Alignment

The implementation pairs pure, deterministic TypeScript domain engines (testable in Node/Vitest without Chrome) with an ephemeral Chrome MV3 background service worker and three thin, synchronized React UI entry points (`popup.html`, `sidepanel.html`, `index.html`).

> **Note on Prototype Alignment:** Any existing early prototype CSS custom properties (`tokens.css` / `global.css`) map seamlessly into Tailwind CSS v4 (`@theme inline`) and CSS `[data-theme][data-mode]` layers without requiring a styling rewrite, while adding `motion/react` (`MotionConfig`) for unified physics and reduced-motion control.

---

## 2. Proposed Project Folder Structure

```text
d:\Context\
├── public/
│   ├── manifest.json                 # Chrome MV3 manifest (source-of-truth)
│   └── icons/                        # Context symbol PNGs (16, 32, 48, 128)
├── popup.html                        # Entry 1: Quick Capture & Resume Popup
├── sidepanel.html                    # Entry 2: In-Flow Live Companion Side Panel
├── index.html                        # Entry 3: Full Context Workspace App
├── src/
│   ├── core/                         # Pure framework-agnostic domain logic (100% unit-tested)
│   │   ├── types/
│   │   │   ├── entities.ts           # Canonical 12-entity TypeScript interfaces
│   │   │   └── protocol.ts           # SW <-> UI typed commands & event diffs
│   │   ├── normalization/
│   │   │   ├── urlNormalizer.ts      # Tracking param stripping, eTLD+1, entity hints
│   │   │   └── titleTokenizer.ts     # Stopwords, site-suffix stripping, n-grams
│   │   ├── grouping/
│   │   │   ├── signalScorer.ts       # 7-signal pairwise scorer + domain cap
│   │   │   ├── invertedIndex.ts      # O(N * K) candidate pair generator
│   │   │   ├── clusteringEngine.ts   # Lock/override precedence + confidence + hysteresis
│   │   │   └── namingAndReasons.ts   # Human labels + top 3 explanation chips
│   │   ├── diff/
│   │   │   └── checkpointDiff.ts     # Deterministic Added/Removed/Note diff engine
│   │   ├── search/
│   │   │   └── localSearch.ts        # Weighted multi-entity substring/token search
│   │   └── validation/
│   │       ├── backupSchema.ts       # Strict backup validator & checksum helper
│   │       └── migrationV1ToV2.ts    # Deterministic schema v1 -> v2 upgrader
│   ├── storage/                      # Persistence adapters (extension origin shared)
│   │   ├── sessionStore.ts           # chrome.storage.session wrapper (LiveTabState + Groups)
│   │   ├── localStore.ts             # chrome.storage.local wrapper (Prefs + Corrections)
│   │   ├── indexedDbClient.ts        # ContextDB schema, transactions, navigator.storage.persist()
│   │   └── repositories/             # WorkspaceRepo, CheckpointRepo, RecoveryRepo, EventRepo
│   ├── background/                   # MV3 Service Worker modules
│   │   ├── index.ts                  # Top-level synchronous listener bootstrap (SW entry)
│   │   ├── discoveryService.ts       # Chrome tabs/windows/tabGroups listeners & reconciler
│   │   ├── privacyGuard.ts           # Incognito gate, restricted URL flag, domain exclusions
│   │   ├── groupingCoordinator.ts    # 350ms/1200ms debouncer + time-slice fallback
│   │   ├── saveOrchestrator.ts       # Atomic Live -> Workspace/Thread/Checkpoint commits
│   │   ├── restoreOrchestrator.ts    # Chunked safe tab opening + duplicate check + pre-restore safety
│   │   ├── recoveryDaemon.ts         # 60s rolling crash buffer + 30-day trash pruning
│   │   └── portHub.ts                # Multi-surface Port registry + diff broadcaster
│   ├── ui/
│   │   ├── theme/
│   │   │   ├── prePaintBoot.ts       # Inline pre-paint FOUC-free theme attribute setter
│   │   │   ├── themes.css            # 4 themes x 2 modes CSS variables + Tailwind @theme
│   │   │   └── ThemeProvider.tsx     # React context + MotionConfig reducedMotion bridge
│   │   ├── components/               # Reusable accessible studio primitives
│   │   ├── hooks/                    # useLiveDesk(), useWorkspaces(), useCommandPalette()
│   │   ├── surfaces/
│   │   │   ├── popup/                # PopupApp.tsx
│   │   │   ├── sidepanel/            # SidePanelApp.tsx
│   │   │   └── app/                  # FullApp.tsx + 17 views & modals
│   │   └── mocks/                    # Explicit Preview Mode seed data (only when chrome API absent)
└── tests/
    ├── unit/                         # Vitest tests for core normalization, grouping, diff, migration
    ├── integration/                  # Chrome API mock + IndexedDB (fake-indexeddb) pipelines
    └── e2e/                          # Playwright Chromium extension multi-window tests
```

---

## 3. Manifest V3 Configuration Specification

```json
{
  "manifest_version": 3,
  "name": "Context — Browser Workspaces & Recovery",
  "version": "1.0.0",
  "description": "Automatically organises open tabs, preserves where you left off, and restores workspaces safely—100% locally.",
  "incognito": "spanning",
  "permissions": [
    "tabs",
    "storage",
    "unlimitedStorage",
    "sidePanel",
    "tabGroups",
    "alarms"
  ],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "Context — Open Quick Desk"
  },
  "side_panel": {
    "default_path": "sidepanel.html"
  },
  "commands": {
    "_execute_action": {
      "suggested_key": { "default": "Ctrl+Shift+K", "mac": "Command+Shift+K" },
      "description": "Open Context Popup"
    },
    "open-side-panel": {
      "suggested_key": { "default": "Ctrl+Shift+L", "mac": "Command+Shift+L" },
      "description": "Toggle Context Side Panel"
    }
  }
}
```
*Strict Prohibitions Enforced:* No `chrome_url_overrides`, no `content_scripts`, no `host_permissions` / `<all_urls>`, no `"history"`, no `"cookies"`.

---

## 4. Chrome Permissions & Optional Capability Handling

- **`tabs`**: Required to read `url`, `pendingUrl`, `title`, `favIconUrl`, `openerTabId`, `groupId` across windows without `<all_urls>` host injection.
- **`storage` & `unlimitedStorage`**: Secures `chrome.storage.session` / `local` and prevents Chromium from evicting historical Workspace & Checkpoint IndexedDB data under disk pressure.
- **`sidePanel`**: Powers the optional persistent in-flow companion panel (`chrome.sidePanel.open()` / `setPanelBehavior`). Because MV3 side panels do not auto-grant `activeTab`, declaring `tabs` provides clean feature parity across Popup, Side Panel, and Full App.
- **`tabGroups`**: Reads native group titles/colors as passive grouping signals and enables explicit, user-triggered *"Apply to Chrome Tab Groups"*. All `chrome.tabGroups` calls are wrapped in capability checks (`if (chrome.tabGroups)`).
- **`alarms`**: Replaces fragile long `setTimeout`s inside ephemeral SW for periodic 60s rolling crash-recovery flush & 24h trash expiry cleanup.
- **Incognito Access:** Verified dynamically with `chrome.extension.isAllowedIncognitoAccess()`. Even if permitted in Chrome settings, `PrivacyGuard` filters out `tab.incognito === true` unless `preferences.incognitoOptIn === true`.

---

## 5. Background Service Worker Architecture

MV3 service workers terminate after ~30 seconds of inactivity. Context guarantees zero missed events and zero split-brain state via four engineering rules:
1. **Top-Level Synchronous Listener Binding:** `src/background/index.ts` binds all `chrome.tabs.*`, `chrome.windows.*`, `chrome.tabGroups.*`, `chrome.runtime.*`, `chrome.commands.*`, and `chrome.alarms.*` handlers synchronously on first tick before any `await`.
2. **Stateless-First + Session Cache Rehydration:** Never treat module-level JS variables as durable truth. On every wake, `ensureHydrated()` acquires an in-process promise coalescer (and `navigator.locks.request('context-sw-state')` around critical writes) to hydrate from `chrome.storage.session` (`~3ms`) and reconcile against `chrome.windows.getAll()`.
3. **Serialized Storage Queue:** Concurrent tab bursts or simultaneous Popup + Full App mutations pass through a single FIFO async lock queue so `LiveTabState` / IndexedDB writes never interleave out of order.
4. **Wake-Up Reconciliation:** On `onStartup`, `onInstalled`, or SW cold boot after >5s silence, `reconcileWithBrowser()` compares cached `chromeTabId`s against active Chrome windows, purging stale IDs and ingesting tabs missed while terminated.

---

## 6. Event-Driven Discovery & 7. Debounced Grouping Pipeline

- **Fast Path (`<= 50ms` coalesced):** `tabs.onActivated`, `tabs.onMoved`, `tabs.onRemoved`, and `favIconUrl`-only updates mutate `chrome.storage.session` directly and push a minimal `TAB_FAST_PATCH` over open `Port`s without invoking the clustering graph.
- **Grouping Path (`350ms` quiet debounce, `1200ms` maxWait):** `tabs.onCreated`, `tabs.onUpdated` (URL/title/groupId), `tabs.onAttached`, `tabs.onDetached`, `tabs.onReplaced` enqueue `dirtyTabKeys` and invoke `runMultiSignalGrouping()` capped at `250ms` execution time (fallback preserves all tabs in `Unsorted` cleanly).

---

## 8. Core TypeScript Data Models & Schemas

```typescript
export type SchemaVersion = 2;
export type WorkspaceStatus = 'active' | 'paused' | 'completed' | 'archived';
export type ThemeId = 'studio' | 'orbit' | 'greenhouse' | 'archive';
export type ColorMode = 'light' | 'dark' | 'system';
export type MotionMode = 'full' | 'reduced' | 'system';

export interface ContextNotes {
  whereLeftOff: string;
  nextStep: string;
  freeformNote?: string;
  updatedAt: number;
}

export interface Workspace {
  id: string;                     // "ws_<uuid>"
  name: string;
  description?: string;
  status: WorkspaceStatus;
  accentToken: string;            // Semantic color key resolved per theme
  iconKey: string;
  isPinned: boolean;
  notes: ContextNotes;
  threadOrder: string[];          // Ordered Thread IDs
  lastRestoredAt?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;       // Soft-delete timestamp (30d Recovery retention)
  schemaVersion: SchemaVersion;
}

export interface Thread {
  id: string;                     // "thr_<uuid>"
  workspaceId: string;
  name: string;
  originAutoGroupKey?: string;
  orderIndex: number;
  isCollapsed: boolean;
  notes?: ContextNotes;
  tabOrder: string[];             // Ordered SavedTabSnapshot IDs
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface SavedTabSnapshot {
  id: string;                     // "stab_<uuid>"
  workspaceId: string;
  threadId: string;
  url: string;
  normalizedUrl: string;
  canonicalKey: string;
  title: string;
  favIconUrl?: string;
  pinned: boolean;
  wasRestricted: boolean;
  orderIndex: number;
  savedAt: number;
}

export interface Checkpoint {
  id: string;                     // "chk_<uuid>"
  workspaceId: string;
  label: string;
  triggerReason: 'manual' | 'pre_restore' | 'auto_interval' | 'migration_initial';
  contentHash: string;            // SHA-256 of normalized workspace tree + notes
  isPinned: boolean;
  snapshot: {
    workspaceName: string;
    status: WorkspaceStatus;
    notes: ContextNotes;
    threads: Array<{ id: string; name: string; notes?: ContextNotes; tabs: SavedTabSnapshot[] }>;
  };
  tabCount: number;
  createdAt: number;
}

export interface LiveTabState {
  sessionKey: string;             // "ltab_<windowId>_<chromeTabId>" (updated cleanly on attach/replace)
  chromeTabId: number;
  windowId: number;
  index: number;
  openerTabId?: number;
  nativeGroupId: number;          // -1 when TAB_GROUP_ID_NONE
  url: string;
  normalizedUrl: string;
  canonicalKey: string;
  registrableDomain: string;
  entitySignature?: string;
  title: string;
  titleTokens: string[];
  favIconUrl?: string;
  pinned: boolean;
  active: boolean;
  incognito: boolean;
  isRestricted: boolean;
  isContextSurface: boolean;
  isDuplicate: boolean;
  duplicateGroupKey?: string;
  firstSeenAt: number;
  lastUpdatedAt: number;
  lastAccessedAt: number;
}

export interface GroupAssignment {
  id: string;                     // Stable hash or "grp_usr_<uuid>" or "grp_unsorted"
  title: string;
  isUnsorted: boolean;
  isLocked: boolean;
  confidence: number;             // 0.00 - 1.00
  explanationReasons: string[];
  liveTabKeys: string[];
  nativeChromeGroupId?: number;
  computedAt: number;
}

export type CorrectionRuleType =
  | 'lock_group'
  | 'rename_group'
  | 'pin_tab'
  | 'merge_groups'
  | 'split_group'
  | 'exclude_domain'
  | 'exclude_pattern';

export interface UserGroupingCorrection {
  id: string;                     // "cor_<uuid>"
  ruleType: CorrectionRuleType;
  targetSignature: string;        // canonicalKey, domain, or group signature
  overrideLabel?: string;
  targetGroupId?: string;
  negativeWithKeys?: string[];
  locked: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RestoreOperation {
  id: string;                     // "rst_<uuid>"
  workspaceId: string;
  threadId?: string;
  checkpointId?: string;
  mode: 'new_window' | 'current_window' | 'missing_only';
  applyChromeTabGroups: boolean;
  lazyLoadTabs: boolean;
  targetWindowId?: number;
  requestedCount: number;
  skippedDuplicateCount: number;
  restoredCount: number;
  failedUrls: Array<{ url: string; reason: string }>;
  executedAt: number;
}

export interface RecoveryRecord {
  id: string;                     // "rec_<uuid>"
  recordType: 'rolling_crash_guard' | 'pre_restore' | 'deleted_workspace' | 'deleted_thread' | 'pre_import' | 'pre_migration_v1';
  label: string;
  relatedWorkspaceId?: string;
  tabCount: number;
  payload: unknown;               // Complete frozen JSON snapshot for 1-click recovery
  createdAt: number;
  expiresAt: number | null;       // null for rolling slots pruned by count (max 10)
}

export interface ActivityEvent {
  id: string;                     // "evt_<uuid>"
  eventType: string;
  entityId?: string;
  summary: string;
  timestamp: number;
}

export interface UserPreferences {
  id: 'prefs_v2';
  onboardingCompleted: boolean;
  themeId: ThemeId;
  colorMode: ColorMode;
  motionMode: MotionMode;
  discoveryPaused: boolean;
  incognitoOptIn: boolean;
  showContextTabInLiveDesk: boolean;
  excludedDomains: string[];
  defaultRestoreMode: 'new_window' | 'current_window' | 'missing_only';
  lazyLoadOnRestore: boolean;
  autoCheckpointEnabled: boolean;
  checkpointRetentionCount: number;
  schemaVersion: SchemaVersion;
}
```

---

## 9. Storage Split & 10. IndexedDB Schema Design

| Store | Quota & Lifecycle | What Lives Here | Why |
| :--- | :--- | :--- | :--- |
| **`chrome.storage.session`** | `10 MB` RAM-backed; clears on browser close | `LiveTabState[]`, `GroupAssignment[]`, native `tabGroupsMap`, pending UI note drafts | Fast reads across SW sleep/wake (`< 5ms`); guarantees live tabs never pollute permanent disk storage. |
| **`chrome.storage.local`** | `10 MB+` (`unlimitedStorage`); persists restarts/updates | `UserPreferences`, `UserGroupingCorrection[]`, tiny active workspace summary index for instant Popup open | Zero async IDB open cost when Popup opens; immediate synchronous/fast settings access. |
| **IndexedDB (`ContextDB`, v2)** | Practically unlimited with `"unlimitedStorage"` + `navigator.storage.persist()` | `workspaces`, `threads`, `savedTabs`, `checkpoints`, `restoreOperations`, `recoveryRecords`, `activityEvents` | Supports thousands of historical snapshots, Checkpoints, and atomic multi-entity transactions safely. |

**IndexedDB Indexes (`ContextDB`):**
- `workspaces`: PK `id`, indexes `by_status` (`status`), `by_deletedAt` (`deletedAt`), `by_updatedAt` (`updatedAt`).
- `threads`: PK `id`, indexes `by_workspaceId` (`workspaceId`), `by_deletedAt` (`deletedAt`).
- `savedTabs`: PK `id`, indexes `by_threadId` (`threadId`), `by_workspaceId` (`workspaceId`), `by_canonicalKey` (`canonicalKey`).
- `checkpoints`: PK `id`, indexes `by_workspaceId_createdAt` (`[workspaceId, createdAt]`), `by_hash` (`contentHash`).
- `restoreOperations`: PK `id`, index `by_workspaceId` (`workspaceId`).
- `recoveryRecords`: PK `id`, indexes `by_type_createdAt` (`[recordType, createdAt]`), `by_expiresAt` (`expiresAt`).
- `activityEvents`: PK `id`, index `by_timestamp` (`timestamp`).

---

## 11. Transactional Saves, 12. Controlled Restoration & 13. Native Chrome Groups

- **Atomic Workspace Save:** Saving `k` selected groups into a Workspace opens a single IndexedDB `readwrite` transaction spanning `['workspaces', 'threads', 'savedTabs', 'checkpoints', 'activityEvents']`. If any write throws (e.g., quota failure), the entire IndexedDB transaction aborts automatically—eliminating half-saved workspaces or orphan tabs.
- **Controlled Batch Restoration:**
  1. Write a `pre_restore` `RecoveryRecord` (if restoring over current state or replacing) before calling Chrome tab APIs.
  2. Filter requested URLs: validate `http://`, `https://`, `file://` cleanly; reject `javascript:`/`data:`/`vbscript:` schemes; capture non-restorable internal `chrome://` URLs into `failedUrls[]` safely.
  3. Query current open tabs if `mode === 'missing_only'` (or dedupe toggle active) to skip tabs whose `canonicalKey` is already open cleanly.
  4. Create window/tabs in **batches of 5 tabs (`60ms` inter-batch yield)** with `active: false` (setting only the final/first primary tab `active: true` cleanly) so Chrome never freezes on 40-tab resumes.
  5. **Native Chrome Tab Groups (Opt-In Only):** Only if `applyChromeTabGroups === true` on the explicit Save or Restore trigger, call `chrome.tabs.group({ tabIds, createProperties: { windowId } })` per Thread and `chrome.tabGroups.update(groupId, { title, color })`. Never move or group unrelated existing tabs!

---

## 14. Multi-Surface Synchronization & 15. Error Handling

- **Multi-Surface Sync:** Each open Popup, Side Panel, and Full App opens a named `chrome.runtime.Port` (`'ui-live-desk'`). Background SW broadcasts incremental `GROUPS_UPDATED`, `TAB_FAST_PATCH`, and `PREFS_UPDATED` events over active ports. Writes into IndexedDB broadcast lightweight invalidation notices via `BroadcastChannel('context-db-sync')` (`{ store, workspaceId }`) so editing a Workspace note in the Side Panel updates the Full App tab immediately.
- **Preview Mode Guard:** When `chrome.tabs === undefined` (e.g., running Vite localhost during UI development), UI adapters load a clearly labeled **Local UI Preview Mode** adapter instead of crashing—tagged with an unmistakable header badge (`Preview Mode — Sample Data`) so live Chrome builds never confuse mock data with real browser tabs.
- **Stale Tab ID Recovery:** Every Chrome API call targeting `chromeTabId` catches `"No tab with id"` and runs a single scoped window reconciliation instead of surfacing an error modal.

---

## 16. Performance, 17. Security & 18. Styling Architecture

- **Large Tab / Library Performance:** Groups with `> 30` tabs or Workspace lists with `> 150` items use fixed-row virtualization (`@tanstack/react-virtual` or lightweight intersection windowing); search operates over pre-normalized `searchText` strings computed once at ingestion/save time.
- **CSP & XSS Defense:** Strict MV3 CSP (`script-src 'self'; object-src 'self'`). All tab titles and URLs render through React escaped text nodes (never `dangerouslySetInnerHTML`); favicons validate `http(s):`/`data:image/`/`chrome-extension:` origins with fallback monogram SVG.
- **FOUC-Free Theme Boot:** Each HTML entry executes a tiny synchronous inline script (< 20 lines) before React mounts reading cached theme/mode keys (mirrored synchronously or via fast attribute cache) so switching pages never flashes white in Dark mode.

---

## 19. Testing & 20. Build / Packaging Plan

- **Unit & Integration (Vitest):** Pure TypeScript coverage for `urlNormalizer`, `signalScorer`, `clusteringEngine` (fuzz-tested up to 500 synthetic tabs under 150ms), `checkpointDiff`, `backupSchema`, and `migrationV1ToV2` using `fake-indexeddb` and mocked `chrome` API stubs.
- **Extension E2E (Playwright Chromium):** Launches real Chromium with `--load-extension=dist/`, opens 25+ tabs across 3 windows, verifies automatic discovery, navigation updates, closing tabs, lock/rename survival across restart, and multi-group saving.
- **Build & Packaging (`Vite + @crxjs/vite-plugin` or explicit multi-entry Rollup):** Outputs deterministic `dist/` containing `manifest.json`, `background.js`, `popup.html`, `sidepanel.html`, `index.html`, hashed JS chunks, and stripped source maps for production `.zip` Chrome Web Store submission.

---

## Sequence Diagrams for Key System Flows

### Flow 1: Initial Onboarding, Permission Grant & Initial Browser Tab Discovery

```mermaid
sequenceDiagram
    actor User
    participant App as "Full App (Onboarding)"
    participant SW as "Background SW"
    participant Chrome as "Chrome Tabs & Windows API"
    participant Store as "session & local Storage"

    User->>App: Completes Welcome & reviews Permission Explanation
    User->>App: Clicks "Grant & Scan Open Tabs"
    App->>Chrome: Check/verify tabs permission & set onboardingCompleted=true
    App->>SW: sendMessage(COMPLETE_ONBOARDING_AND_SCAN)
    SW->>Chrome: windows.getAll({ populate: true, windowTypes: ['normal'] })
    Chrome-->>SW: Return all open windows + 25 tabs
    SW->>Chrome: tabGroups.query({})
    Chrome-->>SW: Return native Chrome tab groups
    SW->>SW: PrivacyGuard filter (strip incognito unless opt-in) & Normalize
    SW->>Store: Persist LiveTabState[] to chrome.storage.session
    SW->>SW: Run initial runMultiSignalGrouping()
    SW->>Store: Persist initial GroupAssignment[] to chrome.storage.session
    SW-->>App: Broadcast INVENTORY_READY over Port
    App-->>User: Transition smoothly to Live Desk showing real clusters & Unsorted
```

### Flow 2: Live Tab Creation, Navigation Update & Debounced Incremental Grouping

```mermaid
sequenceDiagram
    actor User
    participant Chrome as "Chrome Browser"
    participant SW as "Background SW (Discovery + Debouncer)"
    participant Session as "chrome.storage.session"
    participant UI as "Side Panel / Live Desk"

    User->>Chrome: Opens new tab from Search & navigates to docs.example.com
    Chrome->>SW: tabs.onCreated(tab with openerTabId)
    SW->>Session: Upsert LiveTabState (fast immediate card)
    SW->>SW: Start 350ms quiet debounce timer (1200ms maxWait)
    Chrome->>SW: tabs.onUpdated(changeInfo.url)
    Chrome->>SW: tabs.onUpdated(changeInfo.title)
    SW->>Session: Update LiveTabState metadata
    SW->>SW: Reset 350ms timer (no premature flicker)
    Note over SW: 350ms quiet window completes
    SW->>SW: Run incremental runMultiSignalGrouping() + 0.18 hysteresis check
    SW->>Session: Write updated GroupAssignment[]
    SW-->>UI: Push GROUPS_UPDATED diff via chrome.runtime.Port
    UI-->>User: Tab glides smoothly into topic cluster with updated explanation chip
```

### Flow 3: User Locking / Renaming a Group & Surviving a Chrome Restart

```mermaid
sequenceDiagram
    actor User
    participant UI as "Live Desk"
    participant SW as "Background SW"
    participant Local as "chrome.storage.local"
    participant Session as "chrome.storage.session"
    participant Chrome as "Chrome Browser"

    User->>UI: Renames group to "Q4 Launch" & clicks Lock
    UI->>SW: sendMessage(APPLY_CORRECTION { lock_group, rename_group, tabSignature })
    SW->>Local: Save durable UserGroupingCorrection rule
    SW->>Session: Update GroupAssignment (title="Q4 Launch", isLocked=true)
    SW-->>UI: Confirm lock badge visible

    Note over User,Chrome: User restarts Chrome completely (chrome.storage.session clears!)
    Chrome->>SW: runtime.onStartup / SW boots & binds synchronous listeners
    SW->>Local: Load Preferences + durable UserGroupingCorrection rules
    SW->>Chrome: windows.getAll({ populate: true })
    Chrome-->>SW: Re-discover tabs with fresh browser tabIds
    SW->>SW: Match recovered tabs against durable UserGroupingCorrection signatures
    SW->>Session: Rebuild LiveTabState[] & preserve locked "Q4 Launch" group
    SW-->>UI: Render locked "Q4 Launch" group intact on open
```

### Flow 4: Saving Multiple Automatic Groups as a Workspace with Threads, Notes & Initial Checkpoint

```mermaid
sequenceDiagram
    actor User
    participant UI as "Save Workspace Modal"
    participant SW as "Background SW (SaveOrchestrator)"
    participant IDB as "IndexedDB (ContextDB)"
    participant Session as "chrome.storage.session"

    User->>UI: Selects 3 Live Desk groups -> Clicks "Save as Workspace"
    User->>UI: Enters Workspace Name, "Where I left off", "Next step" -> Clicks Save
    UI->>SW: sendMessage(SAVE_WORKSPACE_TRANSACTIONAL { selectedGroupIds, notes, dedupe })
    SW->>Session: Read current LiveTabState[] for selectedGroupIds
    SW->>SW: Normalize & map each group -> Thread + SavedTabSnapshots
    SW->>SW: Compute initial Checkpoint payload & SHA-256 contentHash
    SW->>IDB: Begin SINGLE readwrite transaction (workspaces, threads, savedTabs, checkpoints, activityEvents)
    IDB-->>SW: Commit succeeded atomically
    SW-->>UI: Return saved Workspace ID & broadcast context-db-sync
    Note over Session: Live Chrome tabs & Live Desk remain untouched (strict separation)
    UI-->>User: Tactile Save confirmation toast + optional "View Workspace" link
```

### Flow 5: Creating Checkpoints & Comparing Two Checkpoints

```mermaid
sequenceDiagram
    actor User
    participant UI as "Workspace Details -> Checkpoints"
    participant Repo as "CheckpointRepo (IndexedDB)"
    participant Diff as "Pure CheckpointDiff Engine"

    User->>UI: Adds/reorganizes tabs & edits "Next step", then clicks "Save Checkpoint"
    UI->>Repo: createCheckpoint(workspaceId, label="Post API Review", reason="manual")
    Repo->>Repo: Compute contentHash; compare to latest hash to avoid blank duplicate
    Repo-->>UI: Return new Checkpoint B

    User->>UI: Clicks "Compare" -> Selects Checkpoint A vs Checkpoint B
    UI->>Repo: Fetch snapshot A and snapshot B
    Repo-->>UI: Return frozen payloads
    UI->>Diff: computeCheckpointDiff(snapshotA, snapshotB)
    Diff-->>UI: Return { addedTabs, removedTabs, movedTabs, noteChanges }
    UI-->>User: Render highlighted side-by-side Tab & Resumption Brief diffs
```

### Flow 6: Resuming a Workspace Cleanly with Duplicate Skipping & Pre-Restore Safety

```mermaid
sequenceDiagram
    actor User
    participant UI as "Restore Modal"
    participant SW as "Background SW (RestoreOrchestrator)"
    participant IDB as "IndexedDB"
    participant Chrome as "Chrome Tabs & Windows API"

    User->>UI: Reads Resumption Brief ("Where I left off" / "Next step") & clicks "Resume (Missing Only)"
    UI->>SW: sendMessage(RESTORE_WORKSPACE { workspaceId, mode: 'missing_only', windowMode: 'new_window' })
    SW->>IDB: Read Workspace, Threads, SavedTabSnapshots
    SW->>IDB: Write pre-action RecoveryRecord ("pre_restore") first
    SW->>Chrome: Query currently open tabs to build open canonicalKey set
    SW->>SW: Filter out open duplicates & validate safe URLs (collect failedUrls if restricted)
    SW->>Chrome: windows.create({ focused: true, url: firstTab })
    loop Chunked batches of 5 tabs (60ms yield)
        SW->>Chrome: tabs.create({ windowId, url, pinned, active: false })
    end
    alt User opted into "Group in Chrome Tab Groups"
        SW->>Chrome: tabs.group() + tabGroups.update(title) per Thread
    end
    SW->>IDB: Write RestoreOperation audit + update workspace.lastRestoredAt
    SW-->>UI: Return RestoreResult { restoredCount, skippedDuplicateCount, failedUrls }
    UI-->>User: Show completion brief (or Copy Failed URLs if any restricted skipped)
```

### Flow 7: Service Worker Restart & Recovery Reconciliation with Live Chrome State

```mermaid
sequenceDiagram
    participant Chrome as "Chrome Browser"
    participant SW as "Background SW (Cold Boot)"
    participant Session as "chrome.storage.session"
    participant IDB as "IndexedDB (RecoveryDaemon)"

    Note over SW: MV3 terminated idle SW; 2 tabs closed & 1 opened while asleep
    Chrome->>SW: Wakes SW on tabs.onCreated / user action
    SW->>SW: Top-level synchronous listeners registered immediately
    SW->>Session: Read cached LiveTabState[] & Groups (~4ms)
    SW->>Chrome: windows.getAll({ populate: true, windowTypes: ['normal'] })
    Chrome-->>SW: Live ground-truth windows & tabs
    SW->>SW: Diff live tabs vs cached session keys -> drop closed, adopt new, refresh moved
    SW->>Session: Commit reconciled LiveTabState[]
    SW->>SW: Schedule debounced regroup if membership changed
    alt Browser crashed unexpectedly on cold startup (previous rolling slot unclosed)
        SW->>IDB: Promote previous session snapshot to surfaced Crash Recovery card
    end
    SW-->>Chrome: Reconciliation complete cleanly without duplicate or phantom tabs
```
