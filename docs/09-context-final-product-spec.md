# 09 — Context: Consolidated Final Product Specification

**Version:** 1.0 Consolidated Authoritative Blueprint  
**Consolidates & Reconciles:** `01-competitor-research.md`, `02-positioning-and-differentiation.md`, `03-mvp-spec-and-design-system.md`, `04-final-product-architecture.md`, `05-automatic-intelligence-specification.md`, `06-complete-ux-ui-design.md`, `07-engineering-implementation-plan.md`, `08-qa-and-validation-plan.md`

---

## 1. Vision & Differentiation Summary

**Context** is a local-first Chrome workspace and cognitive context-recovery assistant built to solve the true failure of browser tab overload: **forgetting why you had 35 tabs open and what you needed to do next.**

Unlike OneTab (destructive link graveyard), Session Buddy (flat manual list), Toby (New Tab takeover), or Workona (cloud-hosted paywall SaaS), Context owns the intersection of three pillars:
1. **Zero-Effort Live Discovery & Explainable Grouping:** Automatically discovers every open browser window/tab locally, forms topic-based groups using 7 signals (never domain-only), explains why tabs belong together, keeps ambiguous tabs visible in **Unsorted**, and learns from user locks and corrections.
2. **Cognitive Resumption Briefs:** Every saved **Workspace** and **Thread** preserves *"Where I left off"* and *"Next step"* directly alongside your links, surfaced prominently before and after restoration.
3. **Calm Studio Craft & Vault-Grade Local Safety:** Four complete tactile themes (`Studio`, `Orbit`, `Greenhouse`, `Archive` — each Light & Dark), expressive physics-based Motion, immutable **Checkpoints** with comparison diffs, transactional IndexedDB saves, rolling crash recovery, and zero cloud accounts.

---

## 2. Target Users & Primary Jobs-to-be-Done

- **Primary Personas:** Software engineers, product/design builders, researchers, students, and knowledge workers running 20–250 tabs across 2–5 browser windows across multi-day tasks.
- **Core Jobs-to-be-Done (JTBD):**
  1. *Make sense of chaos right now:* Open Live Desk and immediately see active windows auto-clustered by real task without dragging anything manually.
  2. *Park an unfinished task safely:* Save 1 group, multiple groups, or a whole session into a structured Workspace with a 1-sentence *"Where I left off"* + *"Next step"* note and close tabs without anxiety.
  3. *Resume deep focus effortlessly days later:* Read the Resumption Brief, preview/skip duplicates, and safely reopen the exact Workspace or Thread cleanly in a new window.
  4. *Never lose work to crashes or mistakes:* Undo accidental deletions, roll back Workspace Checkpoints, and recover tabs after browser crashes.

---

## 3. Product Principles & Non-Negotiables

1. **Discover Automatically; Save Intentionally:** Ephemeral live browsing (`chrome.storage.session`) is strictly separated from user-saved Workspaces (`IndexedDB`).
2. **Local-First, Zero-Account Core:** No login wall, no cloud database, no telemetry, no remote LLM calls.
3. **Explainable Intelligence, Never Black-Box Magic:** Always display human-readable reasons for automatic groups; never fabricate fake AI summaries of pages.
4. **Browser Respect:** Never hijack the New Tab page (`chrome_url_overrides`), never silently close, suspend, move, or regroup native Chrome tabs.
5. **Preserve Every Tab:** Failed classifications land visibly in **Unsorted**—no tab ever vanishes silently.

---

## 4. Reconciled Decisions & Scope Boundaries

- **Upgraded from `03` Manual Selection -> Auto-Discovery Default (`04`, `05`):** Tabs never require manual adding; discovery runs continuously via MV3 listeners unless paused.
- **Upgraded Surface Count -> Popup + Side Panel + Full App (`04 §A`):** `sidePanel` added as an in-flow companion for live notes & quick tab filing; `tabs` permission provides full parity without needing `activeTab` from side panel triggers.
- **Upgraded Schema -> `v2` Multi-Entity Architecture (`04 §D`, `07 §8`):** Replaced flat v1 lists with Workspaces, Threads, SavedTabSnapshots, Checkpoints, ContextNotes, LiveTabStates, GroupAssignments, UserGroupingCorrections, RestoreOperations, RecoveryRecords, ActivityEvents, and UserPreferences, with an automatic `v1 -> v2` migration path.
- **Upgraded Storage -> Tri-Tier (`session` + `local` + `IndexedDB`) (`07 §9`):** Prevents hitting Chrome's `10 MB` `storage.local` ceiling on Checkpoints/Recovery (`unlimitedStorage` + `navigator.storage.persist()`).
- **Upgraded Visual System -> 4 Complete Themes + Tailwind CSS + Motion (`06`, `07`):** Expressive studio craft while preserving `02`/`03`'s ban on SaaS bloat and New Tab overrides.
- **Out of Scope for MVP:** Multi-device cloud sync/accounts, remote AI APIs, page DOM scraping (`host_permissions`), team collaboration, Kanban/Gantt boards, automatic tab closing.

---

## 5. System Surfaces & Navigation Architecture

- **Surfaces:**
  1. **Popup (`popup.html`, `400×560`):** 5-second Live Cluster save & Top-3 Workspace quick-resume.
  2. **Side Panel (`sidepanel.html`, `320–420px`):** Always-alongside Live Desk accordion & pinned active Workspace Brief editor.
  3. **Full Context App (`index.html`):** Deep studio with 4 calm top-level navigation anchors (`Live Desk`, `Workspaces`, `Recovery`, `Settings`) + `Cmd/Ctrl+K` Global Search + Onboarding.
  4. **Background Service Worker (`background.ts`):** MV3 event engine, grouping coordinator, save/restore/recovery orchestrator.
- **Workspace Detail Sub-Navigation (`#/workspaces/:id/...`):** `Overview` | `Threads` | `Studio` | `Context Map` | `Checkpoints`.

---

## 6. Functional Feature Specifications

*(Every feature fulfills user problem -> defined behaviour -> architecture position -> required data -> UI interaction -> failure handling -> acceptance criteria across `04 §C` and `06 §C`)*:
- **Live Desk & Multi-Window View:** Complete live inventory filtered by window, auto-grouped with explanations, duplicate/restricted indicators, and Unsorted tray.
- **Workspace Library & Details:** Status lifecycle (`Active`, `Paused`, `Completed`, `Archived`), pinned priority, Resumption Brief (*Where I left off* / *Next step*), and selective Thread/Workspace restore.
- **Workspace Studio:** Dual-pane editor pairing Live Desk tabs beside Workspace Threads for curation, duplicate cleanup, and manual Checkpoint creation.
- **Threads:** Independent sub-streams inside Workspaces with per-thread notes and single-thread restore.
- **Checkpoints & Diffs:** Immutable snapshots (Manual, Pre-Restore, Optional Auto-Interval) with SHA-256 deduplication and side-by-side Tab + Note diff comparison.
- **Context Map:** Visual spatial relationship view of Workspace -> Threads -> Tabs -> Opener chains, with an Accessible List toggle.
- **Recovery Center & Backups:** 60s rolling crash-recovery buffer, 30-day soft-delete undo bin, and schema-validated `.context-backup.json` export/import.

---

## 7. Automatic Discovery & Grouping Rules

- **Discovery (`05 §A`):** Synchronous top-level MV3 listener registration (`tabs`, `windows`, `tabGroups`) + startup reconciliation against `chrome.storage.session` handles hibernation, cross-window drags (`onAttached`/`onDetached`), prerender swaps (`onReplaced`), and SPA navigations cleanly.
- **7-Signal Multi-Dimensional Grouping (`05 §B`):**
  1. Exact URL Entity Signature (`+0.55` max — repo, doc ID, Figma key, Jira ticket, localhost port)
  2. Opener / Search Lineage (`+0.38`)
  3. Semantic Title & Path Token Overlap (`+0.45`)
  4. Native Chrome Tab Group Co-membership (`+0.35`)
  5. Temporal Same-Window Burst (`+0.18`)
  6. Registrable Domain Affinity (**strictly capped at `+0.22`** so unrelated same-site tabs never auto-merge)
  7. Learned Correction / Workspace Affinity (`+0.30`)
- **Calibration & Stability:** Confidence threshold `>= 0.58` with `>= 2` tabs forms named `AutoGroup`; singletons & `< 0.58` remain visible in **Unsorted**. Debounced at `350ms` quiet / `1200ms` maxWait with `0.18` hysteresis switching cost to eliminate flicker.

---

## 8. User Controls & Persistence Guarantees

- **Supported Live Actions:** Rename group, Lock/Unlock group, Move tab (drag or keyboard menu), Merge groups, Split group, Save 1/selected/all groups to Workspace or Thread, Exclude domain/pattern, Pause discovery, Re-cluster unlocked tabs, and explicit opt-in *"Apply to Chrome Tab Groups"*.
- **Persistence Guarantee:** User locks, renames, pins, and domain exclusions persist in `chrome.storage.local` (`UserGroupingCorrection[]`) and apply *before* algorithmic clustering across restarts.

---

## 9. Data Model & Storage Specification

- **12 Canonical Entities (`04 §D`, `07 §8`):** `Workspace`, `Thread`, `SavedTabSnapshot`, `Checkpoint`, `ContextNotes` (Persistent/Historical); `LiveTabState`, `GroupAssignment` (Temporary/Derived in `storage.session`); `UserGroupingCorrection`, `UserPreferences` (Persistent in `storage.local`); `RestoreOperation`, `RecoveryRecord`, `ActivityEvent` (Historical in IndexedDB `ContextDB`).
- **Atomicity:** Multi-entity saves execute inside a single IndexedDB `readwrite` transaction; backups verify SHA-256 checksums and schema rules before mutating state.

---

## 10. UX/UI Direction & Multi-Theme Design System

- **The Context Symbol:** Two stepped tab cards connected by a curved bookmark resumption ribbon (`16px–128px`).
- **Four Complete Themes × Both Light & Dark (`8` Full Variants, `06 §B`):**
  1. **Studio** *(Default)* — Warm architectural paper + forest ink (`#F7F5F0` / `#2B684E` light; `#151614` / `#58B388` dark; `Instrument Serif` + `Plus Jakarta Sans`).
  2. **Orbit** — Crisp spatial slate + cobalt meridian (`#F3F6FA` / `#2558D9` light; `#0D121B` / `#6093FF` dark; `Space Grotesk` + `Inter`).
  3. **Greenhouse** — Botanical sage linen + terracotta (`#F4F7F2` / `#2D6E4E` light; `#111813` / `#64C292` dark; `Fraunces` + `DM Sans`).
  4. **Archive** — Editorial cream parchment + vermilion seal (`#FAF6EE` / `#9E2F23` light; `#171411` / `#E56B5B` dark; `Newsreader` + `Inter`).
- **Coverage:** All `17` specified screens include explicit empty, loading, error, and accessible keyboard states (`06 §C`).

---

## 11. Motion & Interaction Specification

- Powered by **Motion (`motion/react`)** using GPU-composited transforms, `layoutId` smooth cluster reorganization, tactile save/restore progress indicators, `<= 200ms` UI transitions, and full interruption safety.
- Honors both OS `prefers-reduced-motion: reduce` and explicit Settings `motionMode` via `<MotionConfig reducedMotion>`.

---

## 12. Privacy, Permissions & Trust Commitments

- **Minimal Permissions Only:** `tabs`, `storage`, `unlimitedStorage`, `sidePanel`, `tabGroups`, `alarms`.
- **Strict Bans:** Zero `host_permissions`/`<all_urls>`, zero `content_scripts`, zero `"history"`, zero `"cookies"`, zero `chrome_url_overrides`.
- **Incognito Policy:** `"incognito": "spanning"` in manifest + `incognitoOptIn: false` default — Incognito tabs are discarded prior to caching unless the user explicitly enables BOTH Chrome's extension toggle AND Context's Settings toggle.

---

## 13. Chrome MV3 Technical Architecture

- React 19 + TypeScript + Vite + Tailwind CSS + Motion + `ContextDB` (IndexedDB).
- Top-level synchronous SW listeners + `navigator.locks` serialized mutation queue + startup diff reconciliation + multi-surface `Port` & `BroadcastChannel('context-db-sync')` live synchronization + explicit **Preview Mode** isolation when opened outside extension runtime.

---

## 14. Reliability, Recovery & Performance Standards

- **Crash & Delete Safety:** `chrome.alarms` 60s rolling session snapshots (`max 10` slots), automatic `pre_restore` / `pre_import` safety captures, 30-day soft-delete Recovery bin.
- **Controlled Restore:** Chunks tabs (`5` tabs / `60ms` yield), skips open canonical duplicates cleanly when requested, collects non-restorable URLs in `failedUrls[]` without halting remaining tabs.
- **Scale Ceilings:** Sub-quadratic inverted index grouping (`< 30ms` at `100` tabs, `< 150ms` at `500` tabs), hard `250ms` fallback to Unsorted, virtualized UI lists above 30 tabs/group or 150 workspaces.

---

## 15. Testing & Release Acceptance Criteria

Defined in full across `08-qa-and-validation-plan.md` (currently planned specification; not yet executed):
- `0` open `P0` defects across `FUNC-01..13`, `REL-01..07`, `PERF-01..05`, `A11Y-01..05`.
- `100%` automatic multi-window discovery (`25+` tabs / `3+` windows).
- Verified lock/rename survival across full browser restarts.
- WCAG 2.1 AA contrast across all 8 theme variants + full keyboard operability.

---

## 16. Phased Roadmap & Prioritised Implementation Backlog

### Sprint Sequence (Strict Bottom-Up Order)

| Priority / Phase | Module / Deliverable | Key Files & Dependencies | Exit Criteria |
| :--- | :--- | :--- | :--- |
| **P0 — Sprint 1: Pure Core & Storage (`Foundation`)** | Canonical `entities.ts`, `urlNormalizer.ts`, `titleTokenizer.ts`, `signalScorer.ts`, `invertedIndex.ts`, `clusteringEngine.ts`, `migrationV1ToV2.ts`, `ContextDB` IndexedDB + repos | `src/core/**`, `src/storage/**`, Vitest unit & 500-tab benchmark suite | 100% Vitest pass; 500-tab benchmark `< 150ms`; atomic multi-store transaction verified with `fake-indexeddb`. |
| **P0 — Sprint 2: MV3 Service Worker (`Live Engine`)** | `manifest.json`, `background/index.ts`, `discoveryService.ts`, `privacyGuard.ts`, `groupingCoordinator.ts`, `saveOrchestrator.ts`, `restoreOrchestrator.ts`, `recoveryDaemon.ts`, `portHub.ts` | `src/background/**`, MV3 bundle config | SW survives sleep/wake & Chrome restart with zero stale IDs; Incognito exclusion & Pause Discovery pass `REL-01..07`. |
| **P0 — Sprint 3: Theme Engine & Essential UI (`MVP Surfaces`)** | `themes.css` (all 4 themes × Light/Dark), FOUC-free boot, Onboarding + Permissions, Popup (`popup.html`), Side Panel (`sidepanel.html`), Live Desk + AutoGroups + Unsorted + Correction controls, Save Modal, Workspace Library + Details + Threads + Checkpoints + Restore Modal, Recovery, Settings, `Cmd/Ctrl+K` Search | `src/ui/**`, `popup.html`, `sidepanel.html`, `index.html` | Playwright Chromium E2E verifies `FUNC-01..13` and `A11Y-01..04` across all 3 Chrome extension surfaces. |
| **P1 — Sprint 4: Phase 2 Studio Depth (`Differentiators`)** | Workspace Studio split-view editor, interactive Checkpoint Side-by-Side Diff comparator, Context Map spatial SVG/Canvas graph + Accessible List toggle, explicit *"Apply to Chrome Tab Groups"* flow | `src/ui/surfaces/app/studio/`, `map/`, `checkpoints/` | Studio curation, Diff inspector, Context Map pan/filter, and Chrome native grouping pass `FUNC-09`, `FUNC-10`. |
| **P2 — Sprint 5: Hardening & Chrome Web Store Prep** | Bundle audit (`dist/`), store icon & screenshot assets (`16..128px`), production `.zip` strip-sourcemap build, 5-day beta pilot validation (`03` criteria) | Release pipeline & Web Store listing | Clean Chrome Web Store review build & zero `P0`/`P1` regressions. |
| **Future (Post-1.0)** | Encrypted cross-device file bundle export, optional local Chrome Built-in AI (`Prompt API`) note assistant, Session Buddy / OneTab / Toby importers | Optional progressive adapters | Strictly opt-in; never compromises zero-account local-first core. |
