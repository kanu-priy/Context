# 04 — Final Product Architecture & Document Reconciliation

**Status:** Implementation-Ready Specification  
**Supersedes / Reconciles:** `01-competitor-research.md`, `02-positioning-and-differentiation.md`, `03-mvp-spec-and-design-system.md`  
**Scope:** Part 1 (Reconciliation of Foundations) and Part 2 (Product Surfaces, Information Architecture, Functional Architecture, Data Architecture)

---

## Part 1: Document Reconciliation & Resolution of Foundations

Before defining the final architecture, the three foundational planning documents (`01-competitor-research.md`, `02-positioning-and-differentiation.md`, `03-mvp-spec-and-design-system.md`) were audited against the subsequent product requirements (automatic live discovery, intelligent multi-signal grouping with explanations and correction memory, strict live-vs-saved separation, Threads, Checkpoints, Context Map, Recovery, and an expressive multi-theme Studio UI).

### 1.1 Existing Product Decisions That Must Remain

1. **Core Category & Positioning (`01`, `02`):** Context is a **local-first browser workspace and cognitive context-recovery assistant**, not a generic tab-dumper, bookmark wall, Kanban suite, or history scraper. Its defining promise is helping users **understand, preserve, and resume** unfinished multi-tab work via the **Resumption Brief** (*"Where I left off"* + *"Next step"*).
2. **Non-Negotiable Trust & Browser Etiquette (`02`, `03`):**
   - Never hijack Chrome's New Tab page (`chrome_url_overrides.newtab` is prohibited).
   - Never require an account, login, remote server, or telemetry to use the full product.
   - Never inject content scripts, read full webpage DOM content, capture page screenshots, read browser history (`"history"` permission prohibited), or send browsing URLs to remote AI services without explicit opt-in.
   - Never silently close, unload, suspend, rearrange, or natively regroup the user's open Chrome tabs unless the user explicitly invokes an action (e.g., *Restore*, *Apply to Chrome Tab Groups*).
3. **Explainable Deterministic Intelligence (`02`, `03`):** Grouping decisions must show clear human-readable reasons (*"Same GitHub repository"*, *"Opened from this search session"*), never black-box labels or fabricated AI summaries.
4. **Restorative Safety & Reliability (`01`, `03`):** Failed restorations or crashes must never lose saved data. Duplicate-aware opening, pre-restore safety records, and batch restoration safeguards are mandatory.

### 1.2 Missing Technical & UX Details Identified

| Gap Area | Missing in `01`–`03` | Resolved in Final Blueprint |
| :--- | :--- | :--- |
| **Live Discovery Pipeline** | `03` treated tabs as a snapshot polled when saving; no MV3 event reconciliation, multi-window sync, or SW restart recovery existed. | Dedicated incremental MV3 discovery engine (`onCreated`, `onUpdated`, `onMoved`, `onAttached`, `onDetached`, `onRemoved`, `onActivated`) backed by `chrome.storage.session` and startup reconciliation (`05`, `07`). |
| **Workspace Depth** | `03` had flat `SavedTab[]` inside a `Workspace`. No way to separate sub-streams of work or track workspace evolution over time. | Added **Threads** (related sub-groups within a Workspace), **Checkpoints** (immutable snapshots with diff comparison), and **Context Map** (visual relationship graph). |
| **Grouping Control & Memory** | `03` allowed accepting/dismissing suggestions once, with no persistent lock, rename, merge, split, exclude, or reassignment memory. | Added persistent `UserGroupingCorrection` store and `LockedGroup` semantics (`05`). |
| **Storage Scaling & Safety** | `03` relied primarily on `chrome.storage.local` (`10 MB` Chrome MV3 limit without `unlimitedStorage`). Large tab libraries + Checkpoints + Recovery records would overflow. | Split storage: `chrome.storage.session` (live cache), `chrome.storage.local` (settings, preferences, small fast indexes), **IndexedDB** + `navigator.storage.persist()` (workspaces, threads, checkpoints, recovery, activity log) (`07`). |
| **Browser Side Panel** | Not evaluated in `03`. | Evaluated and adopted as a focused **Live Companion & Resumption Drawer** (`04 §A`). |
| **Multi-Theme Expressive UI** | `03` defined one minimal Studio palette. Subsequent creative direction requires 4 complete themes (each Light + Dark), expressive motion, and 17 defined screens. | Reconciled in `06` while keeping navigation calm and uncluttered. |

### 1.3 Contradictions Resolved

| Topic | Contradiction Between `01`–`03` and Later Discussions | Final Architectural Decision |
| :--- | :--- | :--- |
| **1. Manual Selection vs. Automatic Discovery** | `03 §Core Loop` focused on manually selecting tabs first ("Select tabs -> Save as workspace") with optional grouping suggestions. Later requirements mandate **automatic discovery and automatic clustering by default**, with zero manual tab adding. | **Automatic discovery & grouping is the default.** Every accessible open tab appears automatically in Live Desk and is clustered with confidence scoring; ambiguous tabs remain visible in **Unsorted**. However, **discovery does not save permanently**: tabs stay ephemeral until the user saves a group, selected groups, or all groups into a Workspace. |
| **2. Product Surfaces (`Popup` + `App` vs. `Side Panel`)** | `03 §Architecture` restricted UI to Popup + Full Page App. Later architecture asks whether a Side Panel is justified. | **Three UI surfaces are justified with strict separation of duties:** Popup (5-second capture & resume), Side Panel (persistent in-flow Live Desk & Context Notes companion while browsing), and Full Workspace App (Studio, Context Map, Checkpoints, Recovery, Library). |
| **3. Visual Minimalism vs. Expressive Studio Themes** | `03 §Design Principles` forbade animations/gradients that feel heavy, whereas later UX direction calls for a creative-studio look with 4 complete themes (`Studio`, `Orbit`, `Greenhouse`, `Archive`, each light + dark) and rich `Motion` animations. | **Preserve calm hierarchy, upgrade craft and expressiveness.** Keep the ban on generic purple-glow AI slop, distracting bouncing widgets, and cluttered dashboards. Implement the 4 tactile, light/dark-complete themes with purposeful, interruptible physics-based Motion and `prefers-reduced-motion` parity. |
| **4. Styling & Motion Stack** | `03` mocked plain CSS tokens; Part 5 specifies React + TypeScript + **Tailwind CSS** + **Motion**. | **Tailwind CSS + CSS Custom Property Theme Tokens + Motion (`motion/react`)** is the authoritative target stack (`07`), allowing theme switching in `< 16ms` without component rewrites. |
| **5. Screen Count (`6` vs `17` screens)** | `03` listed ~6 views to avoid nav bloat; Part 4 specifies 17 distinct screens/states. | Keep primary top-level navigation to **4 calm anchors** (`Live Desk`, `Workspaces`, `Recovery`, `Settings`) plus `Cmd/Ctrl+K` Search. House Workspace Details, Studio, Threads, Context Map, Checkpoints, Modals, Theme Showcase, Onboarding, and Permission Prompts as structured sub-views, tabs, and overlays (`04 §B`, `06`). |
| **6. Native Chrome Tab Groups** | `01`/`02` forbid touching open browser tabs; later specs require optional application of Context groups to native Chrome tab groups. | **Never auto-mutate native Chrome tab groups.** Native Chrome `groupId`/color/title are read passively as weak signals; Context only creates or updates Chrome tab groups when the user clicks an explicit *"Apply to Chrome Tab Groups"* action. |

### 1.4 Commoditised Features vs. MVP Scope Guardrails

- **Already Commoditised (Must Exist Cleanly, Not as Headline Identity):** Multi-window tab listing, one-click save/restore of a tab batch, search/filter by title/URL, JSON export/import, dark mode.
- **Out of Scope for MVP (Explicitly Deferred to Prevent Bloat):** Cloud accounts & cross-device sync servers, team multiplayer workspaces, automated cloud LLM summarization, webpage text scraping (`host_permissions` for page injection), automatic tab discarding/closing rules, Kanban boards / calendars / time tracking, Firefox/Safari ports (design cleanly around WebExtension interfaces, target Chrome MV3 first).

### 1.5 Preservation of the 15 Essential Product Requirements

| # | Essential Requirement | Guaranteed By Subsystem / Doc |
| :--- | :--- | :--- |
| 1 | Automatically discover all accessible currently open tabs across windows | Browser Discovery & Startup Reconciler (`04`, `05`) |
| 2 | Automatically display the live tab inventory | Live Desk across Full App, Side Panel, and Popup (`04`, `06`) |
| 3 | Intelligently identify and group related tabs | Multi-Signal Incremental Grouping Engine (`05`) |
| 4 | Keep uncertain tabs visible in an Unsorted group | Confidence Calibration & Fallback Unsorted Cluster (`05`) |
| 5 | Explain why tabs have been grouped | Group Explanation Chips & Signal Inspector (`05`, `06`) |
| 6 | Remember user corrections and respect locked groups | Correction Memory & Lock Precedence Rules (`05`, `07`) |
| 7 | Keep live tabs separate from permanently saved workspaces | Dual-Tier Persistence (`chrome.storage.session` vs IndexedDB) (`04`, `07`) |
| 8 | Allow saving a single group, multiple groups, or a selected workspace | Flexible Save Pipeline (New Workspace / Existing Workspace / Thread) (`04`, `06`) |
| 9 | Preserve user's own "Where I left off" and "Next step" notes | First-Class `ContextNotes` on Workspaces, Threads, & Checkpoints (`04`, `06`) |
| 10 | Maintain reliable workspace checkpoints and restoration | Immutable Checkpoints + Batch/Window Restoration (`04`, `07`) |
| 11 | Never silently modify, close, or rearrange unrelated browser tabs | Strict Explicit-Action-Only Browser Mutation Policy (`04`, `05`) |
| 12 | Keep browsing data local by default | Local-Only Storage + Zero External Network Calls (`04`, `05`) |
| 13 | Never require an account for the core MVP | Zero-Auth Local-First Architecture (`04`, `07`) |
| 14 | Never hijack the browser's New Tab page | Explicit Manifest Ban on `chrome_url_overrides` (`04`, `07`) |
| 15 | Do not scrape webpage content or send browsing data to external AI | Strict Metadata-Only Permission Model (`tabs`, `storage`, `unlimitedStorage`, `sidePanel`, optional/declared `tabGroups`) (`04`, `05`) |

---

## Part 2: Final Product Architecture

### A. Product Surfaces

Context intentionally uses **four runtime surfaces** (three user-facing UIs + one headless background coordinator). Every surface has a strict responsibility boundary so no UI duplicates another unnecessarily.

| Surface | Entry Point | Primary Job | Interaction Horizon | Shared State Channel |
| :--- | :--- | :--- | :--- | :--- |
| **1. Extension Popup** | Toolbar icon (`popup.html`, ~400x560px) | **Quick Glance & 5-Second Action:** See live cluster count, open/save a detected group, quick-resume top 3 workspaces, pause discovery. | `< 10 seconds` | Reads SW snapshot + IndexedDB summary; sends intent commands via `chrome.runtime.sendMessage`. |
| **2. Browser Side Panel** *(Justified)* | Chrome Side Panel (`sidepanel.html`, `320px–420px` collapsible) | **In-Flow Companion:** Stay docked next to live work so the user can watch automatic clusters settle, drag a live tab into an active Workspace/Thread, or update *"Where I left off"* / *"Next step"* without leaving their page. | Active working session (`minutes–hours`) | Persistent `chrome.runtime.Port` subscription to live inventory diffs + IndexedDB reactive queries. |
| **3. Full Context App** | Dedicated extension tab (`index.html`, opened on-demand, pinned optional) | **Deep Context Environment:** Live Desk across all windows, Workspace Library, Workspace Details & Studio, Threads, Context Map graph, Checkpoint History & Diffs, Recovery Center, Global Search, Onboarding & Settings. | Deep organization & resumption (`session switch`) | Direct IndexedDB + `Port` to SW + `BroadcastChannel('context-ui-sync')`. |
| **4. Background Service Worker** | MV3 `background.ts` (ephemeral event worker) | **Truth & Pipeline Engine:** Synchronous top-level Chrome listeners, incremental tab inventory, debounced grouping engine, correction application, atomic save/checkpoint/restore orchestration, crash/pre-restore safety captures. | Event-driven (wakes on browser/UI events, idles cleanly) | Owns write locks for `chrome.storage.session` and serialized write queues for IndexedDB. |
| **5. Onboarding & Settings Flows** | Sub-routes inside Full App (`#/onboarding`, `#/settings`) | **Consent, Control & Hygiene:** Explain permissions before scanning, configure incognito opt-in, excluded domains, theme/motion, native Chrome group defaults, JSON backup/export/wipe. | First run & periodic maintenance | Persists `UserPreferences` in `chrome.storage.local` + broadcasts preference updates. |

#### Surface Justification & Chrome MV3 Constraints
- **Why Side Panel IS Justified:** Unlike bookmark managers used once a day, Context models active research sessions. Switching away to a full extension tab breaks spatial memory while researching or updating a *"Next step"* note. Chrome's `chrome.sidePanel` API allows Context to sit beside the user's primary tab cleanly.
- **Verified MV3 Side Panel Constraint:** Per Chrome `sidePanel` documentation, triggering the side panel does **not** grant `activeTab` host permission automatically. Because Context already declares `"tabs"` permission (explicitly explained during Onboarding) and never injects content scripts into host pages, all UI surfaces operate consistently without needing `activeTab`.
- **Popup vs. Side Panel vs. Full App Rule:** Popup never hosts full forms, Context Maps, or Checkpoint diffs; it routes complex operations directly into the Full App (e.g., `chrome.tabs.create({ url: chrome.runtime.getURL('index.html#/workspaces/...') })`) or opens the Side Panel (`chrome.sidePanel.open()`).

```mermaid
flowchart LR
    subgraph ChromeBrowser["Chrome Browser APIs"]
        T["chrome.tabs / windows / tabGroups"]
        SP["chrome.sidePanel"]
        CMD["chrome.commands"]
    end

    subgraph SW["Background Service Worker (background.ts)"]
        EVT["Event Collector & Debouncer"]
        GRP["Incremental Grouping Engine"]
        ORC["Save / Checkpoint / Restore Orchestrator"]
    end

    subgraph Storage["Local Persistence"]
        SES["chrome.storage.session (Live Inventory + Clusters)"]
        LOC["chrome.storage.local (Prefs + Corrections + Fast Index)"]
        IDB["IndexedDB (Workspaces, Threads, Checkpoints, Recovery, Events)"]
    end

    subgraph Surfaces["UI Surfaces"]
        POP["Popup (Quick Capture & Resume)"]
        SIDE["Side Panel (In-Flow Companion)"]
        APP["Full App (Studio, Map, Checkpoints, Recovery)"]
    end

    T --> EVT
    CMD --> ORC
    EVT --> SES
    EVT --> GRP
    GRP --> SES
    LOC --> GRP
    ORC --> IDB
    ORC --> T

    SW <-->|"Port + Messages"| POP
    SW <-->|"Port + Messages"| SIDE
    SW <-->|"Port + Messages"| APP
    UI_SYNC["BroadcastChannel UI Sync"]
    POP --- UI_SYNC
    SIDE --- UI_SYNC
    APP --- UI_SYNC
```

---

### B. Information Architecture

Context maintains a **two-tier navigation architecture** so first-time and daily users experience a calm 4-item rail while power workflows remain 1 click away inside Workspaces.

#### Tier 1: Primary Navigation (MVP Persistent Left Rail / Mobile Drawer)
1. **Live Desk** (`#/live`) — Default home after onboarding. Displays live open browser windows, automatically formed **Topic Groups** (with confidence badge, *"Why grouped"* explanation, and quick **Save Group** action), and the always-visible **Unsorted** tray. Includes a top **Resumption Strip** highlighting the 2 most recently active Workspaces.
2. **Workspaces** (`#/workspaces`) — Filterable library of saved user projects showing status (`Active`, `Paused`, `Completed`, `Archived`), progress indicators, last *"Where I left off"* summary, *"Next step"* callout, tab/thread counts, and 1-click **Resume**.
3. **Recovery** (`#/recovery`) — Timeline of safety captures: pre-restore snapshots, crash/unexpected browser restart recovery records, accidental delete undo buffer, and local JSON archive backup/restore.
4. **Settings** (`#/settings`) — Theme & Motion studio (Studio, Orbit, Greenhouse, Archive + Light/Dark), Privacy & Permissions (Pause Discovery, Excluded Domains, Incognito opt-in, Delete All Data), Chrome Integration preferences, Keyboard Shortcuts, and Backup Export/Import.
5. **Global Search Trigger (`Cmd/Ctrl+K`)** — Omnipresent header command bar searching across live tabs, auto groups, saved workspaces, threads, saved tabs, context notes, and checkpoints simultaneously.

#### Tier 2: Progressive Workspace Detail Sub-Architecture (`#/workspaces/:id/...`)
Inside any opened Workspace, a clean secondary segmented header exposes depth without bloating the global rail:
- **Overview** (`.../overview`) — Resumption Brief (*"Where I left off"*, *"Next step"*), Workspace Health, quick-resume options (New Window / Current Window / Missing Tabs Only), and live sync status.
- **Threads** (`.../threads`) — Sub-groups within the workspace (e.g., *"API Docs"*, *"Competitor Pricing"*, *"Checkout Bug"*), each preserving its own mini-notes, tab list, and selective thread restore.
- **Workspace Studio** (`.../studio`) — Focus split-view editor to curate tabs, merge/split threads, move items from Live Desk into the Workspace, clean duplicate/stale URLs, and capture a manual **Checkpoint**.
- **Context Map** (`.../map`) — Interactive spatial graph showing how Threads, Tabs, Opener lineages (`openerTabId`), and Workspaces relate visually. *(Progressive enhancement in MVP -> full spatial pan/zoom cluster map).*
- **Checkpoints** (`.../checkpoints`) — Chronological timeline of manual, auto-pre-restore, and optional interval snapshots with side-by-side **Checkpoint Diff Comparison** (*Added / Removed / Note Changes*) and rollback/restore.

#### MVP vs. Secondary vs. Future Classification

| Scope Tier | Capabilities Included |
| :--- | :--- |
| **Essential MVP** | Onboarding & Permission Consent; Live Desk (multi-window + auto groups + Unsorted + explanations); Correction Memory (rename, lock, merge, split, move tab, exclude); Save Group / Multi-Group / Selection to Workspace; Workspace Library & Details; Resumption Brief (*Where I left off* / *Next step*); Threads inside Workspaces; Checkpoints (manual + pre-restore); Safe Restoration (new window / current window / selective); Recovery Center; Global Search; Popup + Side Panel + Full App; 4 Themes (Light/Dark) + Reduced Motion. |
| **Secondary (Phase 2 Polish)** | Context Map interactive node-link visual canvas; Side-by-side Checkpoint Diff visual inspector; Explicit *"Apply to Chrome Tab Groups"* sync; Custom Theme Accent Fine-Tuning; Scheduled Workspace Review Reminders (local browser notifications). |
| **Future (Post-1.0)** | Encrypted file-based E2EE bundle export for cross-machine transfer; Optional opt-in local WebLLM/Chrome Built-in AI (`Prompt API`) note drafting; Import converters from Session Buddy / OneTab / Toby exports. |

---

### C. Functional Architecture (15 Subsystems)

Each subsystem operates through typed command/event contracts. Below is the complete behavioral specification for every subsystem.

#### 1. Browser Discovery
- **User Problem:** Users with 30–300 open tabs refuse tools that require manual tab curation before providing value.
- **Defined Behaviour:** Immediately after permission confirmation (and on every Chrome startup / SW wake), queries `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })` plus `chrome.tabGroups.query({})`. Registers synchronous top-level MV3 listeners for `tabs` (`onCreated`, `onUpdated`, `onMoved`, `onActivated`, `onRemoved`, `onAttached`, `onDetached`, `onReplaced`), `windows` (`onCreated`, `onRemoved`, `onFocusChanged`), and `tabGroups` (`onCreated`, `onUpdated`, `onRemoved`, `onMoved`). Reconciles live state with `chrome.storage.session` on startup using browser ID verification.
- **Architecture Position:** Background Service Worker ingestion layer; feeds Tab Metadata Collection.
- **Required Data:** Chrome Window objects, Tab objects, TabGroup objects, `discoveryPaused` flag, `incognitoOptIn` boolean.
- **UI Interaction:** Transparent live badge count on extension icon; live stream updates in Live Desk & Side Panel; "Discovery Paused" banner if paused.
- **Failure Handling:** Handles `No tab with id` / stale IDs gracefully by queueing a scoped window reconciliation pass rather than crashing; handles restricted `chrome://`, `chrome-extension://`, `edge://`, `about:` URLs by flagging `isRestricted: true` without failing batch ingestion.
- **Acceptance Criteria:** Discovering 100 tabs across 4 windows completes `< 150ms`; creating, navigating, moving, or closing a tab reflects in open UI surfaces within `< 250ms` after debounce.

#### 2. Tab Metadata Collection
- **User Problem:** Raw Chrome `Tab` objects lack session-stable continuity across navigation and contain transient URLs (`pendingUrl`), broken favicons, or noise.
- **Defined Behaviour:** Extracts permitted fields only: `chromeTabId`, `windowId`, `index`, `url` (or `pendingUrl` while loading), `title`, `favIconUrl`, `pinned`, `active`, `lastAccessed`, `openerTabId`, `groupId`, `incognito`, `status`. Generates a session-local `liveTabKey` and tracks `firstSeenAt` + `lastNavigatedAt`.
- **Architecture Position:** Immediately downstream of Browser Discovery in SW.
- **Required Data:** `chrome.tabs.Tab`, native `chrome.tabGroups.TabGroup` metadata.
- **UI Interaction:** Supplies clean metadata for tab cards (favicon fallback SVG on missing/restricted icons, window badge, opener badge).
- **Failure Handling:** Restricted URLs or missing titles fall back cleanly to `"Browser System Page"` / hostname without blocking sibling tabs. Incognito tabs are discarded immediately at ingestion unless `incognitoOptIn === true && isAllowedIncognitoAccess === true`.
- **Acceptance Criteria:** Zero `content_scripts`, zero history reads, zero DOM scraping; missing favicons never produce broken `<img>` icons in UI.

#### 3. Metadata Normalisation
- **User Problem:** Tracking parameters (`utm_source`, `fbclid`, `ref`), URL fragments, and repetitive site suffixes (`- Google Search`, `| Notion`) distort grouping and duplicate checks.
- **Defined Behaviour:** Produces `normalizedUrl` (strips tracking query params from a curated list, normalizes trailing slashes, preserves meaningful query params like `?v=`, `?q=`, `?tab=`, hashes meaningful paths), extracts `canonicalDomain`, `registrableDomain` (eTLD+1), `pathSegments`, `cleanedTitleTokens` (stopword-filtered), and `entityHints` (e.g., GitHub `owner/repo`, Google Docs doc ID, Figma file key, Jira/Linear ticket key).
- **Architecture Position:** Stateless pure utility module in shared engine (`src/core/normalization/`), runnable in SW and unit tests.
- **Required Data:** Raw URL and title strings.
- **UI Interaction:** Hidden machinery; powers crisp sub-labels (e.g., `github.com/acme/api`) and better search matching.
- **Failure Handling:** Malformed/non-HTTP URLs (`about:blank`, `file://`, `view-source:`) bypass URL constructor failures cleanly via guarded parsing and mark `schemeCategory`.
- **Acceptance Criteria:** Identical resources differing only in `utm_*` or `#section` resolve to identical `canonicalKey`.

#### 4. Duplicate Detection
- **User Problem:** Users accidentally open the same doc, PR, or search page 3–5 times across windows, cluttering Workspaces and wasting memory on restore.
- **Defined Behaviour:** Detects two duplicate classes: **Exact Duplicate** (`normalizedUrl` match) and **Near Duplicate** (same entity key such as same YouTube video ID or GitHub PR number with different view tab `/files` vs `/commits`). Marks duplicate flags non-destructively in Live Desk and Workspace Studio without closing any browser tab.
- **Architecture Position:** Post-normalisation enrichment pass before Grouping & Save.
- **Required Data:** Normalized `LiveTabState[]` or `SavedTabSnapshot[]`.
- **UI Interaction:** Shows subtle *"Duplicate in Window 2"* / *"Already saved in Workspace X"* indicator pill; offers optional *"Deduplicate on Save"* toggle in Save modal & Workspace Studio.
- **Failure Handling:** Never deletes or closes duplicate tabs automatically; if two duplicates have different pinned states, keeps the pinned one as canonical candidate.
- **Acceptance Criteria:** Duplicate indicator accurately identifies identical normalized URLs across different windows without hiding tabs from Live Desk.

#### 5. Automatic Grouping
- **User Problem:** Flat tab lists across multiple windows are unreadable; domain-only grouping lumps unrelated YouTube tutorials with music or unrelated Google Docs together.
- **Defined Behaviour:** Executes a multi-signal, confidence-aware clustering pipeline (specified completely in Document `05`): evaluates user correction locks/overrides first, then scores similarity across URL entity/path overlap, opener/parent-child tree affinity, domain affinity (capped weight), temporal co-opening window, title keyword/stem overlap, and native Chrome group co-membership. Produces `AutoGroup[]` with human-readable titles, signal-derived explanation strings, `confidenceScore` (`0.0–1.0`), and routes items below threshold to **Unsorted**.
- **Architecture Position:** Debounced incremental pipeline (`350ms` quiet window / `1200ms` max wait) inside Background SW.
- **Required Data:** `LiveTabState[]`, `UserGroupingCorrection[]`, `ExcludedRule[]`.
- **UI Interaction:** Live Desk updates smoothly with Motion `layoutId` transitions; clicking *"Why grouped?"* reveals exact contributing signals.
- **Failure Handling:** If clustering throws or times out (`> 250ms` budget), falls back to safe preservation: all tabs remain visible in **Unsorted** + previous valid assignments so zero tabs ever vanish.
- **Acceptance Criteria:** Ambiguous/single unrelated tabs land in **Unsorted**; cohesive multi-domain tasks (e.g., GitHub PR + Linear issue + localhost + Docs for same feature) cluster together with an accurate explanation.

#### 6. Group Preference & Correction Memory
- **User Problem:** Automatic tools lose user trust if they overwrite manual renames, undo merges, or pull excluded domains back into groups on the next navigation event.
- **Defined Behaviour:** Stores durable `UserGroupingCorrection` records: `lock_group`, `rename_group`, `move_tab_to_group`, `merge_groups`, `split_group`, `exclude_domain`, `exclude_tab_pattern`. On every grouping pass, locked groups and explicit tab-to-group bindings execute **before** algorithmic clustering. Learned domain/title-cluster affinities bias future group naming and assignment locally.
- **Architecture Position:** Persistent rule layer in `chrome.storage.local` + IndexedDB mirror, consulted by Automatic Grouping Engine.
- **Required Data:** `UserGroupingCorrection[]`, `LiveTabState[]`.
- **UI Interaction:** Inline controls on every group card (Rename, Lock/Unlock, Merge, Split, Exclude Domain, Move tab pill/drag). Clear *"Locked by you"* badge.
- **Failure Handling:** Conflicting rules resolve deterministically by most specific scope (`exact tab URL > entity key > pinned group rule > domain rule`) and latest timestamp; rule corruption falls back to ignoring corrupt rule with warning toast.
- **Acceptance Criteria:** Renaming and locking a group survives tab updates, closing/reopening new related tabs, and full Chrome browser restarts.

#### 7. Workspace Management
- **User Problem:** Users need to convert fleeting research sessions into durable, structured projects without bookmark clutter.
- **Defined Behaviour:** Supports creating a Workspace from **All Detected Groups** (preserving groups as Threads), **Selected Groups**, **One Group**, or **Manual Selection** (optional), plus merging new live tabs into an **Existing Workspace**. Maintains lifecycle states (`active`, `paused`, `completed`, `archived`), color/icon tokens, pinned priority, and soft-delete (`deletedAt` -> Recovery bin for 30 days before permanent purge).
- **Architecture Position:** Core domain service over IndexedDB (`workspaces` store).
- **Required Data:** `Workspace`, `Thread[]`, `SavedTabSnapshot[]`, `ContextNotes`.
- **UI Interaction:** Workspace Save Modal, Workspace Library grid/list, Workspace Details, Workspace Studio, Quick Save from Popup/Side Panel.
- **Failure Handling:** All workspace writes use single-commit IndexedDB readwrite transactions (workspace + initial threads + tabs + initial checkpoint together) so partial saves cannot occur.
- **Acceptance Criteria:** Saving a 4-group live session creates 1 Workspace with 4 corresponding Threads, all tab metadata preserved, and zero alteration to open browser tabs.

#### 8. Thread Management
- **User Problem:** A single project often contains distinct sub-tracks (e.g., *"Visa Research"* has Flights, Embassy Rules, Housing). Dumping 35 tabs into one flat Workspace list destroys clarity.
- **Defined Behaviour:** Within a Workspace, tabs organize cleanly inside named **Threads** (plus an optional `General` thread for unthreaded workspace tabs). Threads support ordering, collapsing, per-thread brief notes, selective restoration (restore just 1 Thread instead of the entire Workspace), splitting a Thread out into its own Workspace, or absorbing a newly discovered Live Desk AutoGroup as a new Thread.
- **Architecture Position:** Sub-entity service inside Workspace domain (`threads` + `savedTabs` IndexedDB stores).
- **Required Data:** `Thread`, `SavedTabSnapshot[]`.
- **UI Interaction:** Expandable thread cards in Workspace Details, side-by-side Studio column manager, node clusters in Context Map.
- **Failure Handling:** Deleting a Thread moves its tabs either to `General` or soft-deletes them into Recovery (user choice in confirm dialog); orphan tabs are auto-assigned to `General` on migration/load.
- **Acceptance Criteria:** User can restore a single Thread (e.g., 5 tabs) without opening the remaining 25 tabs of the Workspace.

#### 9. Context Notes
- **User Problem:** Opening 12 tabs two days later still wastes 10 minutes asking *"Why did I save this and what was I doing?"*
- **Defined Behaviour:** Provides structured, lightweight **Resumption Brief** prompts attached to Workspaces, Threads, and captured in Checkpoints:
  - **`whereLeftOff`** (*"Where I left off"* — e.g., *"Finished API rate-limit docs; blocked on OAuth callback error"*)
  - **`nextStep`** (*"Next step"* — e.g., *"Test token refresh in staging and update PR #42"*)
  - Optional freeform `contextNote` / checklist tasks (`string[]` or lightweight bullets).
  Auto-timestamps `notesUpdatedAt`. Never fabricates fake AI summaries; drafts remain strictly user-authored (with optional non-intrusive metadata context chips like *"Last active tab: PR #42"*).
- **Architecture Position:** Embedded + indexed domain component on Workspace/Thread/Checkpoint records.
- **Required Data:** `ContextNotes` value object.
- **UI Interaction:** Inline editable brief cards right at the top of Save Modal, Side Panel companion, and Workspace Details; prominently surfaced during **Resume**.
- **Failure Handling:** Optimistic local draft auto-save every `500ms` into `chrome.storage.session` while typing so closing a popup mid-sentence preserves the draft on reopen.
- **Acceptance Criteria:** Writing a *"Next step"* note during save immediately shows it on the Workspace card, Side Panel, and Resume Brief overlay.

#### 10. Checkpoints
- **User Problem:** Users update workspaces over days or accidentally delete tabs/change notes while exploring; without snapshots, workspace evolution is destructive.
- **Defined Behaviour:** Creates immutable `Checkpoint` snapshots of a Workspace (capturing full Thread tree, `SavedTabSnapshot[]`, and `ContextNotes` at `createdAt`). Triggers:
  1. **Manual Checkpoint** (*"Save Checkpoint"* + optional label like *"Before client call"*).
  2. **Automatic Pre-Restore Checkpoint** (safety snapshot before destructive workspace replacement/sync).
  3. **Configurable Auto-Checkpoint** (opt-in setting: snapshot when workspace changes significantly after >30 min interval, bounded by configurable retention limit, default 25 per workspace with pinned checkpoints exempt from pruning).
  Supports **Diff Comparison** (`addedTabs`, `removedTabs`, `movedTabs`, `noteChanges`) and **Restore Workspace State to Checkpoint**.
- **Architecture Position:** Append-only versioned snapshot store (`checkpoints` in IndexedDB).
- **Required Data:** `Checkpoint`, serialized Workspace snapshot payload, `triggerReason`.
- **UI Interaction:** Checkpoints tab inside Workspace Details + visual Diff Drawer + *"Checkpoint saved"* subtle toast.
- **Failure Handling:** Deduplicates back-to-back identical auto-checkpoints via content hash so storage is never spammed; quota warnings allow pruning old unpinned auto-checkpoints.
- **Acceptance Criteria:** Modifying tabs in a Workspace after creating Checkpoint A allows inspecting exact diff vs Checkpoint A and rolling back cleanly.

#### 11. Restoration
- **User Problem:** Tab restorers often crash Chrome with 50 eager tabs loading at once, duplicate tabs already open, or wipe current work unexpectedly.
- **Defined Behaviour:** Executes controlled, non-destructive restoration across multiple modes:
  - **Open in New Window** (recommended default for focused Workspace resumption)
  - **Append to Current Window**
  - **Restore Missing Tabs Only** (skips URLs already open in target window / browser)
  - **Restore Single Thread / Selected Tabs**
  - **Optional Native Tab Group Wrapping** (only if user toggles *"Group restored tabs in Chrome"* — uses `chrome.tabs.group()` + `chrome.tabGroups.update()`).
  Uses **chunked/throttled creation** (batches of 5 tabs, optional `discarded` / lazy-load mode where supported or inactive creation `active: false` with only previously active tab focused last) and records a `RestoreOperation` + `RecoveryRecord` *before* mutating windows.
- **Architecture Position:** Orchestrator inside Background SW (`src/background/restoreEngine.ts`).
- **Required Data:** `Workspace` / `Thread` / `Checkpoint`, current `LiveTabState[]`, `UserPreferences`.
- **UI Interaction:** Split Restore Button / Restore Modal displaying *"Where I left off"*, duplicate skip count, lazy-load toggle, and live progress indicator if >15 tabs.
- **Failure Handling:** Invalid/non-restorable restricted URLs (`chrome://settings` if blocked by context or malformed) are skipped safely and reported in `RestoreOperation.failedUrls` so user can copy them manually; remaining tabs succeed cleanly.
- **Acceptance Criteria:** Restoring a 30-tab Workspace opens all valid URLs accurately in order, preserves pinned state, keeps active focus on the right tab, records the RestoreOperation, and skips existing open tabs when *"Missing only"* is selected.

#### 12. Search
- **User Problem:** With 80 live tabs, 15 Workspaces, and 40 Checkpoints, users need instant retrieval by any fragment: tab title, domain, URL path, Workspace name, or *"Next step"* phrase.
- **Defined Behaviour:** Pure local substring + tokenized weighted search across: Live Tabs, Auto Groups, Workspaces, Threads, Saved Tabs, Context Notes, and optionally Checkpoints. Ranks exact Workspace/note matches highest, followed by Live Tabs, Threads, and Saved Tabs. Highlights matched terms and supports keyboard navigation (`Up/Down/Enter`).
- **Architecture Position:** In-memory/indexed client search service (`src/core/search/`) hydrated incrementally on app/popup/sidePanel open.
- **Required Data:** Cached Live Desk snapshot + Workspace/Thread/SavedTab index.
- **UI Interaction:** Global `Cmd/Ctrl+K` Command Palette + inline filter bar on Live Desk and Workspaces pages.
- **Failure Handling:** Large libraries (>5,000 saved tabs) execute search over pre-tokenized normalized strings in `< 30ms` with chunked/debounced input (`100ms`).
- **Acceptance Criteria:** Searching a phrase from *"Where I left off"* finds the exact Workspace and jumps directly to its Resumption Brief or Resume action.

#### 13. Recovery & Backups
- **User Problem:** Browser crashes, accidental deletes, extension updates, or machine switches cause permanent anxiety in extension users (Top #1 complaint in `01-competitor-research.md`).
- **Defined Behaviour:** Three-layer safety net:
  1. **Automatic Rolling Live Session Recovery Buffer:** Every 60s when changes occurred + on graceful `windows.onRemoved`, writes a lightweight rolling session snapshot (`max 10` rolling slots) in IndexedDB so a sudden Chrome crash preserves what was open before restart.
  2. **Pre-Restore & Pre-Delete Safety Records:** Deleting a Workspace/Thread or running an overwriting action creates a `RecoveryRecord` (30-day soft-delete retention + 1-click Undo).
  3. **Full Portable JSON Backup / Export / Import:** Schema-versioned `.context-backup.json` export with checksum validation on import (`Merge` or `Replace` with auto-backup first).
- **Architecture Position:** Safety service spanning SW + IndexedDB (`recoveryRecords`, `activityEvents` stores).
- **Required Data:** `RecoveryRecord`, Workspace trees, `LiveTabState` snapshots.
- **UI Interaction:** Dedicated **Recovery Center** (`#/recovery`) with timeline, diff preview, 1-click Restore / Undo, and Export/Import wizard in Settings.
- **Failure Handling:** Validates imported JSON strictly against Zod/TypeScript schema validators before touching live IndexedDB; always takes an automatic pre-import backup snapshot first.
- **Acceptance Criteria:** Deleting a Workspace moves it to Recovery; restoring from Recovery recovers every Thread, Tab, Note, and Checkpoint losslessly.

#### 14. Permissions & Privacy
- **User Problem:** Users rightly distrust extensions that quietly request broad `<all_urls>` access or exfiltrate browsing URLs.
- **Defined Behaviour:** Requests minimal Chrome MV3 permissions:
  - `"tabs"` — Read open tab URL, title, favicon, window/opener relationships.
  - `"storage"` — Persist user preferences, correction rules, and session state.
  - `"unlimitedStorage"` — Prevent browser eviction of Workspace/Checkpoint IndexedDB stores.
  - `"sidePanel"` — Provide optional docked Live Companion panel.
  - `"tabGroups"` — Optional/explicit read of Chrome group titles/colors and explicit user-triggered native group application.
  Explicitly bans `<all_urls>` host permissions, `"history"`, `"bookmarks"`, `"cookies"`, and `"scripting"`. Incognito defaults to **Disabled** (`"incognito": "spanning"` in manifest + `incognitoOptIn: false` preference + `isAllowedIncognitoAccess()` verification). Provides **Pause Discovery**, **Excluded Domains/Patterns**, and **Delete All Local Data**.
- **Architecture Position:** Cross-cutting policy gate (`PrivacyGuard`) in Background SW before storage or UI projection.
- **Required Data:** `UserPreferences` privacy block, `ExcludedRule[]`.
- **UI Interaction:** Onboarding Transparency screen, Privacy indicator shield in footer/Settings, Excluded Domain chip editor, Incognito status explainer.
- **Failure Handling:** If Incognito toggle is enabled in Chrome settings but paused in Context, Context strictly strips `tab.incognito === true` items before any memory cache, grouping, or disk write.
- **Acceptance Criteria:** Inspecting `manifest.json` confirms zero host permissions / history / scripting permissions; pausing discovery halts tab tracking immediately.

#### 15. Theme & Preference Management
- **User Problem:** Single-theme productivity tools feel clinical or fatiguing across day/night contexts, while poorly implemented themes cause flashing or layout breakage.
- **Defined Behaviour:** Manages 4 complete visual themes (**Studio**, **Orbit**, **Greenhouse**, **Archive**) across **Light / Dark / System Auto** polarity, plus **Motion Intensity** (`Full`, `Reduced`, `System`), Live Desk grouping sensitivity, default Restore mode, and Checkpoint retention policy. Applies `data-theme` and `data-mode` attributes before first paint via tiny synchronous inline boot script to prevent FOUC (Flash of Unstyled Content).
- **Architecture Position:** Shared preference state in `chrome.storage.local` + reactive `ThemeProvider` across all UI surfaces.
- **Required Data:** `UserPreferences`.
- **UI Interaction:** Theme Studio preview cards in Settings & Onboarding + quick Light/Dark toggle in header.
- **Failure Handling:** Unknown/legacy theme ID safely falls back to `studio` + `system` polarity; CSS tokens always provide root fallback values.
- **Acceptance Criteria:** Switching between any of the 8 theme variants (`4 themes x 2 modes`) updates all open surfaces simultaneously with zero flash and `>= 4.5:1` contrast compliance.

---

### D. Data Architecture

#### 1. Entity Definitions & Lifetime Classification

| # | Entity | Identifier Strategy | Storage Location | Lifetime Class | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `Workspace` | `ws_<uuid>` | IndexedDB (`workspaces`) | **Persistent** | User-owned project container with status, brief summary, timestamps, soft-delete flag. |
| 2 | `Thread` | `thr_<uuid>` | IndexedDB (`threads`) | **Persistent** | Named sub-stream inside a Workspace organizing related tabs and thread notes. |
| 3 | `SavedTabSnapshot` | `stab_<uuid>` | IndexedDB (`savedTabs`) | **Persistent** | Point-in-time saved tab entry (normalized URL, title, favicon ref, pin flag, order, addedFromLiveAt). |
| 4 | `Checkpoint` | `chk_<uuid>` | IndexedDB (`checkpoints`) | **Historical** | Immutable point-in-time snapshot of a Workspace tree + notes + hash + trigger reason. |
| 5 | `ContextNotes` | Embedded value object (`updatedAt`) | Inside `Workspace`, `Thread`, `Checkpoint` | **Persistent / Historical** | User-authored `"Where I left off"`, `"Next step"`, and optional note bullets. |
| 6 | `LiveTabState` | `ltab_<windowId>_<chromeTabId>` + `sessionTabSeq` | `chrome.storage.session` + SW RAM | **Temporary (Ephemeral)** | Current open Chrome tab metadata, normalized tokens, restricted/incognito/duplicate flags. Never written permanently on browse. |
| 7 | `GroupAssignment` | `grp_<deterministicHash>` or `grp_usr_<uuid>` | `chrome.storage.session` (derived) / `local` (if pinned/locked shell) | **Derived (Recomputable)** | Output of Automatic Grouping Engine: label, tab keys, confidence (`0-1`), reason badges, lock state, `isUnsorted`. |
| 8 | `UserGroupingCorrection` | `cor_<uuid>` | `chrome.storage.local` + IndexedDB backup | **Persistent** | User rule (`lock`, `rename`, `pin_tab`, `merge`, `split`, `exclude_domain`, `exclude_pattern`) surviving restarts. |
| 9 | `RestoreOperation` | `rst_<uuid>` | IndexedDB (`restoreOperations`) | **Historical** | Record of restore execution: target Workspace/Thread, mode, opened windowId, tab counts, failed URLs. |
| 10 | `RecoveryRecord` | `rec_<uuid>` | IndexedDB (`recoveryRecords`) | **Historical (Bounded TTL / Slots)** | Crash-recovery rolling snapshots, pre-restore safety backups, and soft-deleted Workspace/Thread archives. |
| 11 | `ActivityEvent` | `evt_<uuid>` | IndexedDB (`activityEvents`) | **Historical (Capped, e.g., 500 events)** | Lightweight user/system audit log (`workspace_saved`, `checkpoint_created`, `restored`, `group_locked`). |
| 12 | `UserPreferences` | Singleton `'prefs_v2'` | `chrome.storage.local` | **Persistent** | Theme, polarity, motion preference, discovery pause, incognito opt-in, excluded domains, grouping & checkpoint policies, schema version. |

#### 2. Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    WORKSPACE ||--o{ THREAD : "contains"
    WORKSPACE ||--o{ CHECKPOINT : "snapshots"
    WORKSPACE ||--o{ RESTORE_OPERATION : "restored_via"
    WORKSPACE ||--|| CONTEXT_NOTES : "has_resumption_brief"
    THREAD ||--o{ SAVED_TAB_SNAPSHOT : "organizes"
    THREAD ||--|| CONTEXT_NOTES : "has_thread_notes"
    CHECKPOINT ||--|| CONTEXT_NOTES : "freezes_notes"

    LIVE_TAB_STATE }o--|| GROUP_ASSIGNMENT : "assigned_to"
    USER_GROUPING_CORRECTION ||--o{ GROUP_ASSIGNMENT : "constrains_or_locks"
    GROUP_ASSIGNMENT ||--o{ SAVED_TAB_SNAPSHOT : "promoted_on_user_save"

    RECOVERY_RECORD }o--o| WORKSPACE : "safeguards_or_recovers"
    ACTIVITY_EVENT }o--o| WORKSPACE : "logs_action_on"
    USER_PREFERENCES ||--o{ USER_GROUPING_CORRECTION : "configures_exclusions"

    WORKSPACE {
        string id PK
        string name
        string status
        string accentToken
        boolean isPinned
        number schemaVersion
        number createdAt
        number updatedAt
        number deletedAt
    }

    THREAD {
        string id PK
        string workspaceId FK
        string name
        number orderIndex
        string originAutoGroupKey
        boolean isCollapsed
        number updatedAt
    }

    SAVED_TAB_SNAPSHOT {
        string id PK
        string workspaceId FK
        string threadId FK
        string url
        string canonicalKey
        string title
        string favIconUrl
        boolean pinned
        number orderIndex
        number savedAt
    }

    CHECKPOINT {
        string id PK
        string workspaceId FK
        string label
        string triggerReason
        string contentHash
        json snapshotPayload
        boolean isPinned
        number createdAt
    }

    CONTEXT_NOTES {
        string whereLeftOff
        string nextStep
        string freeformNote
        number updatedAt
    }

    LIVE_TAB_STATE {
        string sessionKey PK
        number chromeTabId
        number windowId
        number openerTabId
        number nativeGroupId
        string url
        string canonicalKey
        string title
        boolean isRestricted
        boolean isDuplicate
        number lastUpdatedAt
    }

    GROUP_ASSIGNMENT {
        string id PK
        string title
        boolean isUnsorted
        boolean isLocked
        number confidence
        json explanationReasons
        json liveTabKeys
        number computedAt
    }

    USER_GROUPING_CORRECTION {
        string id PK
        string ruleType
        string targetSignature
        string overrideLabel
        boolean locked
        number createdAt
        number updatedAt
    }

    RESTORE_OPERATION {
        string id PK
        string workspaceId FK
        string threadId
        string mode
        number targetWindowId
        number requestedCount
        number restoredCount
        json failedUrls
        number executedAt
    }

    RECOVERY_RECORD {
        string id PK
        string recordType
        string label
        json payload
        number createdAt
        number expiresAt
    }

    ACTIVITY_EVENT {
        string id PK
        string eventType
        string entityId
        string summary
        number timestamp
    }

    USER_PREFERENCES {
        string id PK
        string themeId
        string colorMode
        string motionMode
        boolean discoveryPaused
        boolean incognitoOptIn
        boolean autoCheckpointEnabled
        number checkpointRetentionCount
        number schemaVersion
    }
```

#### 3. Data-Flow Diagram (Mermaid)

```mermaid
flowchart TD
    B["Chrome Tabs & Windows Events"] -->|"1. Discover (if not paused)"| N["Normalizer & Privacy Filter (Drop restricted/incognito unless opt-in)"]
    N -->|"2. Ephemeral Update"| S["chrome.storage.session: LiveTabState[]"]
    S -->|"3. Debounced Trigger (350ms)"| G["Automatic Grouping Engine"]
    C["chrome.storage.local: UserGroupingCorrection[]"] -->|"Applies Locks, Merges, Exclusions"| G
    G -->|"4. Derived Clusters + Unsorted + Reasons"| S

    S -->|"Live Sync (Port)"| UI["UI Surfaces (Live Desk / Side Panel / Popup)"]
    UI -->|"User Correction (Lock/Rename/Move/Merge)"| C
    UI -->|"Explicit Save Group(s) + Notes"| TX["Transactional Save Orchestrator"]

    TX -->|"Single Atomic Transaction"| IDB[("IndexedDB: Workspaces, Threads, SavedTabs, Initial Checkpoint")]
    TX -->|"Audit"| EVT["IndexedDB: ActivityEvents"]

    UI -->|"Explicit Resume Request"| RST["Restoration Orchestrator"]
    IDB -->|"Read Workspace/Thread"| RST
    RST -->|"Pre-Action Safety Snapshot"| REC["IndexedDB: RecoveryRecords"]
    RST -->|"Chunked chrome.tabs/windows Create"| B
    RST -->|"Log Result & Failed URLs"| IDB

    S -->|"60s Rolling Crash Guard"| REC
```

#### 4. Schema Versioning, Migrations, Deletion, Backup & Recovery

- **Schema Versioning:** Every storage root carries `schemaVersion` (current unified target: `schemaVersion = 2`, migrating cleanly from `03`'s `v1`).
  - **`v1 -> v2` Deterministic Migration:**
    1. Read legacy `ContextStoreV1` from `chrome.storage.local`.
    2. Take an automatic pre-migration `RecoveryRecord` (`recordType: 'pre_migration_v1'`).
    3. Convert each `v1.Workspace` (`tabs: SavedTab[]`) into a `v2.Workspace` + one default `Thread` (`name: "Main Thread"`, `orderIndex: 0`) owning those `SavedTabSnapshot` records + an initial `Checkpoint` (`triggerReason: 'migration_initial'`).
    4. Migrate `v1.UserSettings` to `v2.UserPreferences` (`themeId: 'studio'`, preserving dark/light choice).
    5. Verify IndexedDB record counts match source counts; keep read-only `v1_legacy_backup` key in `chrome.storage.local` for 14 days before cleanup.
- **Deletion Semantics:**
  - *Soft Delete (Workspaces & Threads):* Sets `deletedAt` and writes a `RecoveryRecord` (`expiresAt: +30 days`). Reversible with 1 click in Recovery Center.
  - *Permanent Purge / Delete All Local Data:* Settings action requiring typed/explicit confirmation (`"DELETE"` or two-step modal); clears `chrome.storage.session`, `chrome.storage.local`, and deletes/re-initializes IndexedDB stores cleanly while leaving Chrome browser tabs untouched.
- **Backup & Recovery:**
  - Export generates a self-describing JSON envelope (`{ format: "context-backup", schemaVersion: 2, exportedAt, sha256Checksum, preferences, corrections, workspaces, threads, savedTabs, checkpoints }`). Excludes ephemeral `LiveTabState`.
  - Import validates JSON structure + checksum, creates an automatic `pre_import` RecoveryRecord, and runs a transactional import (`Merge by new IDs` or `Replace all`).
