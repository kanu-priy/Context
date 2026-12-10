# 12 — Built System Audit, Gap Analysis & Future Feature Roadmap

**Date:** December 2026  
**Scope:** Complete engineering audit of what is actually built and verified in `d:\Context` (`v1.0.0`), concrete technical/UX gaps identified in the current build, and deep feasibility + differentiation analysis for upcoming ease-of-use and privacy-first AI capabilities.

---

## Part 1 — What Is Already Built & Verified Today

Context is **no longer just a prototype or planning doc**—it is a compiled, strictly typed Chrome Manifest V3 extension (`dist/`), with 4 React 19 UI entry points, zero external backend dependencies, zero AI API calls, and automated Vitest + Testing Library verification.

### 1. Extension Surfaces (`public/manifest.json` + `vite.config.ts`)

| Surface | Entry File | Role & Verified Capabilities |
| :--- | :--- | :--- |
| **Full Workspace App** | `index.html` (`src/app/App.tsx`) | Multi-view studio app: Onboarding, Live Desk (`CurrentTabsPage`), Workspace Library (`WorkspacesPage`), Workspace Detail (`Overview`, `Threads`, `Studio`, `Context Map`, `Checkpoints`), Recovery Center (`RecoveryPage`), Settings & Theme Studio (`SettingsPage`), plus global `CommandPalette`. |
| **Toolbar Popup** | `popup.html` (`src/popup/PopupApp.tsx`) | Compact `360px` view (`Ctrl+Shift+K` / `Cmd+Shift+K`): top live cluster preview, Quick Save with optional **Park & close saved tabs**, recent Workspaces list with 1-click **Resume**, light/dark toggle, Side Panel launcher. |
| **Chrome Side Panel** | `sidepanel.html` (`src/sidepanel/SidePanelApp.tsx`) | Docked in-flow companion (`Ctrl+Shift+L` / `Cmd+Shift+L`): live auto-groups with lock/tab focus + quick add to pinned workspace, pinned **Resumption Brief** editor (`Where I left off` / `Next step`), live drift indicator. |
| **Standalone Landing Page** | `landing.html` (`src/landing/LandingPage.tsx`) | Interactive product showcase & before/after workflow demo shown on `npm run dev` preview boot and standalone `landing.html`. |
| **MV3 Background Worker** | `src/background/index.ts` | Dual-threshold (`350ms` quiet / `1200ms` maxWait) incremental tab reconciliation, action badge counter, `chrome.storage.session` ephemeral cache, `chrome.alarms` 2-minute rolling crash guard (`captureRollingCrashGuard`, excluding incognito & internal tabs), startup interrupted-run marking. |

### 2. Core Intelligence & Domain Engines (100% Local, Deterministic TypeScript)

- **Live Browser Discovery & Sync (`src/browser/chromeClient.ts`, `src/browser/inventoryStore.ts`):**
  - Queries open tabs across multiple Chrome windows (`chrome.windows.getAll({ populate: true })`), tracks window index, focus, pinned state, opener hierarchy (`openerTabId`), native Chrome tab group metadata (`tabGroups`), incognito opt-in filtering, restricted URL classification (`chrome://`, `chrome-extension://`, `about:`), and explicit preview-mode labeling outside Chrome.
- **Deterministic Multi-Signal Grouping (`src/grouping/similarity.ts`):**
  - Tokenizes titles and URLs (`STOP_WORDS`, `GENERIC_PORTAL_DOMAINS`), applies workflow rules (`WORKFLOW_RULES` + entity keys), boosts opener chains and window proximity, calculates confidence (`high` / `medium`), keeps uncertain pages visible in `Unsorted`, explains grouping reasons + signal tags, and enforces persistent `GroupCorrections` (`rename`, `lock`, `merge`, `split`, `move`/`reassign`, `unsort`, `undo`).
- **Cross-Window Entity & Drift Engine (`src/workspace/driftDetector.ts`):**
  - `extractDevEntityKeys()` extracts normalized project signals locally (`ticket:ENG-104`, `repo:owner/repo`, `local:<port>`, `preview:<host>`, `gdoc:<id>`, `figma:<id>`).
  - `computeWorkspaceDrift()` compares any saved workspace against all currently open Chrome windows to surface exact open matches, window spread count, missing closed tabs, and newly opened related tabs.
- **Journaled Restore & Re-Assembly (`src/workspace/restoreService.ts`, `src/app/components/ResumeTaskModal.tsx`):**
  - Conservative URL canonicalization & safety validation (`http:`/`https:` checks, blocking unsafe schemes like `javascript:` / `data:`).
  - Interactive preflight inspection: checkpoint switcher, thread/tab selection, `All-Already-Open` focus guard, 3 duplicate policies (`separate_copies`, `skip_existing`, `reassemble_window`), layout choice (`single_new_window` vs recreating `original_windows`), per-tab overrides, and optional native `chrome.tabGroups` application.
  - Persists `RestoreRun` journals (`plannedTabIds`, `createdTabIds`, `skippedTabIds`, `failedTabs`, `targetWindowIds`) before/during/after creation so interrupted runs survive service worker sleep or browser restarts.
- **Local Vault, Checkpoints & Crash Recovery (`src/storage/schema.ts`, `storageService.ts`, `indexedDbClient.ts`, `RecoveryPage.tsx`):**
  - Schema v2 with migration from v1, runtime validation, serialized `chrome.storage.local` writes, `ContextVaultDB` IndexedDB mirror, automatic pre-restore/pre-edit checkpoints + `checkpointDiff.ts` diff viewer, Markdown Handoff Brief export (`formatWorkspaceBriefMarkdown`), 30-day soft-deleted workspace undo bin, and JSON backup export/import.

### 3. Design System & Verification Status

- **Themes & Motion:** 4 complete theme palettes (`Studio`, `Orbit`, `Greenhouse`, `Archive`) across both Light and Dark modes (`tokens.css` + `global.css`), zero-flash `public/theme-boot.js`, `motion/react` transitions honoring `prefers-reduced-motion` + user motion setting.
- **Automated Verification (`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`):** All pass cleanly across 9 Vitest suites (unit, grouping scale benchmarks at 300 & 500 tabs, schema/URL validation, restore service journaling, drift/reassembly, popup, and React Testing Library end-to-end flows).

---

## Part 2 — Deep Audit: Real Gaps & Friction Spotted in Current Build

1. **No Live-Chromium End-to-End Automated Test Yet (`playwright-core` unused in scripts):**
   - *Reality check:* All 33+ Vitest tests run in `jsdom` with mocked `chrome.*` APIs. MV3 nuances—such as Chrome service-worker idle unload mid-restore, real `chrome.tabs.move` across multi-monitor windows, favicon URL loading rules, and `chrome.tabGroups` color/title updates—still require manual testing via `chrome://extensions -> Load unpacked`.
2. **Side Panel Drift Detection Exists, But Lacks 1-Click "Fold Drifted Tabs" Inline:**
   - *Gap:* `SidePanelApp.tsx` calculates and renders `Live Drift: N open · +M new matching tab(s)` (`computeWorkspaceDrift`), yet there is no single button directly on that drift badge to fold those `+M` matching live tabs into the pinned workspace or trigger re-assembly directly.
3. **Onboarding Cognitive Load (`OnboardingPage.tsx`):**
   - *Gap:* New users currently see the 4-palette switcher (`Studio`, `Orbit`, `Greenhouse`, `Archive`) during onboarding before having tested tab discovery or saved a first task. Keeping onboarding single-focused (Permissions -> First Live Discovery -> First Save) reduces drop-off.
4. **Purely Rule-Based Clustering Breaks on Zero-Overlap SaaS / Cross-Site Research:**
   - *Gap:* Deterministic heuristics accurately group shared repos, localhost ports, ticket keys, and opener chains, **but fail when a single project spans disjoint tools** (e.g., an AWS Console tab, a Stripe Dashboard page, a Notion PRD opened days ago, and a Sentry stack trace with different titles and zero shared tokens). Those fall into `Unsorted`.
5. **Blank-Brief Friction Under Time Pressure:**
   - *Gap:* Developers often close or switch tasks mid-incident. When they skip filling *Where I left off* and *Next step*, returning days later degenerates back into scanning cold tab titles.
6. **Storage Quota & Large History Scaling:**
   - *Gap:* Currently `ContextStoreV2` writes both to `chrome.storage.local` (`10 MB` Chrome default without `unlimitedStorage`, already granted) and mirrors snapshots to `IndexedDB`. Over months of checkpoints (hundreds of workspaces × rolling recovery records), migrating heavy binary/historical checkpoint payloads exclusively to IndexedDB while keeping only active index metadata in `chrome.storage.local` avoids `JSON.stringify` serialization spikes on popup startup.

---

## Part 3 — Deep Analysis of Proposed New Features & AI Roadmap

### Category A: High-Leverage Non-AI Improvements (Ship Immediately / Low Risk)

| Feature | User Problem Solved | Implementation Fit & Technical Cost | Differentiation Impact |
| :--- | :--- | :--- | :--- |
| **1. 1-Click "Fold Drifted Tabs" in Side Panel & Live Desk** | New related tabs spawned 2 days after parking sit scattered in random windows. | Reuse `drift.newRelatedTabs` + `addTabsToWorkspace`; add 1 inline button in `SidePanelApp.tsx` and `WorkspaceDetailPage.tsx`. Very low risk (~1–2 hrs). | **High.** Turns passive drift detection into active task maintenance competitors lack. |
| **2. Smart Pre-filled Brief Suggestions on Save** | Users skip writing *"Where I left off"* when rushing to park tabs. | Use `extractDevEntityKeys` + active tab title to pre-populate non-empty editable draft text in `SaveWorkspaceModal` & `PopupApp`. Zero permissions/AI needed. | **Medium-High.** Increases brief completion rate cleanly. |
| **3. Toolbar Drift Badge Mode (Setting Option)** | Current badge shows total open tabs (e.g., `42`), which becomes background noise. | Option in `SettingsPage` + `background/index.ts` to show *drifted/interrupted task count* or *open clusters* instead of raw tab count. | **Medium.** Makes toolbar badge meaningful without nagging popups. |
| **4. Live Chromium Playwright E2E Harness** | Catch real Chrome API regressions before Web Store releases. | Use installed `playwright-core` to launch persistent Chromium context with `--load-extension=./dist` against local fixture pages (`tabs`, `windows.create`, `tabGroups`). | **Critical engineering safety net.** |

---

### Category B: Privacy-First AI Features (Targeted Strictly Where Deterministic Rules Stop)

> **Design Rule:** Never build a generic "AI chat sidebar" or replace fast deterministic clustering with slow/expensive LLM calls on every tab switch. Every AI feature must be **opt-in**, **metadata-only (never scrape full webpage DOM)**, and **gracefully degrade** back to deterministic rules when offline or unconfigured.

#### Privacy & Security Architecture (Mandatory Foundation)
1. **Tier 1 — Zero-Cloud Local Execution (Default Preferred):**
   - **Chrome Built-in AI (`LanguageModel` / Gemini Nano)** when supported by the user's Chrome channel — zero network traffic, zero API keys, instant privacy audit compliance.
   - **Local Ollama (`http://localhost:11434`)** via explicit optional host permission request (`chrome.permissions.request({ origins: ['http://localhost:11434/*'] })`) only when toggled on by the user.
2. **Tier 2 — Optional Bring-Your-Own-Key (BYO API Key):**
   - Support Gemini / OpenAI / Anthropic endpoints via user-provided API key saved locally in `chrome.storage.local`, requesting narrow host permission dynamically only for the chosen API origin (preserving strict minimal default Chrome Web Store permissions!).
3. **URL & PII Redaction Pipeline (`sanitizeForAi(tab)` before any inference):**
   - Never transmit raw `url` strings containing sensitive query parameters or auth tokens.
   - Strip query keys matching `token`, `auth`, `code`, `key`, `secret`, `session`, `sig`, `#access_token`, emails in URLs, and localhost credentials.
   - Completely exclude `isRestricted`, `incognito`, and `excludedDomains` tabs from AI payloads—no exceptions.
   - Compute deterministic content hash / response cache (`Map<unsortedSignature, AiClusterSuggestion>`) so AI runs only on explicit user action or settled quiet boundaries, never per tab event.

#### Deep Evaluation of the 5 AI Features

| Feature | Exact Integration Point | Model Input (Strict Metadata Only) | Value vs Differentiation | Failure Modes & Mitigations |
| :--- | :--- | :--- | :--- | :--- |
| **1. Smart Rescue for `Unsorted` Tabs** | New opt-in **"Smart Sort Unsorted"** button inside `CurrentTabsPage` (`Unsorted` section) + `src/ai/unsortedClassifier.ts`. | Titles + hostname + sanitized 2-segment path of **only Unsorted tabs** + existing Workspace names (for affinity hints). | **High.** Solves cross-tool SaaS tasks (AWS + Stripe + Notion) that rule engines drop into Unsorted, without slowing down known clusters or copying Retomi's always-on AI group mutation. | Model hallucinates non-existent URLs or splits locked groups -> **Validate returned tab indices strictly against input array**, reject invalid IDs, never overwrite `lockedGroups`. |
| **2. 1-Click "Draft Brief" on Park / Save** | Sparkle **"Draft Brief"** button inside `SaveWorkspaceModal.tsx` and `PopupApp.tsx`. | Cluster tab titles, active tab flag, sanitized paths, optional user hint. | **Very High.** Eliminates empty-brief abandonment while keeping user ownership (outputs editable draft fields, never auto-saves unread notes). | Latency (>2s) blocks quick close -> **Run async cleanly; user can always save immediately without waiting.** |
| **3. "30-Second Re-Entry Brief" in Resume Modal** | Collapsible insight strip at top of `ResumeTaskModal.tsx` when resuming after >24h or when drift exists. | Saved *Where I left off* + *Next step*, checkpoint diff (`checkpointDiff.ts`), and drifted live tab titles. | **Unique Differentiator.** Connects *past intent* + *live browser drift* into actionable re-entry (e.g., *"You parked PR #88; since then 2 docs tabs are already open in Window 2 — start with the Stripe 409 doc"*). | Model gives vague platitudes -> Strict structured prompt enforcing concrete tab titles and 3 short bullets max. |
| **4. Semantic Intent Search in Command Palette** | Toggle / fallback match inside `CommandPalette.tsx` (`Ctrl+K`) when substring search returns <3 matches. | Natural language query vs indexed Workspace summaries, notes, checkpoint labels, and tab domains/titles. | **Medium-High.** Finds *"that OAuth refresh bug"* even when saved titles say `RFC 6749`. Local lightweight BM25 + synonym expansion works offline even without an LLM; AI enhances ranking cleanly. | Slow search latency breaks typing feel -> Substring search stays synchronous (`<5ms`); semantic AI match streams asynchronously underneath when paused typing (`300ms`). |
| **5. Pre-Save Detour & Stale Tab Triage** | Optional subtle chips inside `SaveWorkspaceModal.tsx` highlighting off-topic tabs (`youtube.com`, generic searches, stale `New Tab`). | Candidate tabs list + inferred task goal. | **Medium.** Prevents workspace bloat cleanly, though deterministic rules already catch most generic noise. | False-positive flagging an actual YouTube tutorial -> Always mark suggestions cleanly as **advisory only** (pre-checked state respects user's selection unless user clicks *"Uncheck suggested detours"*). |

---

## Part 4 — Recommended Phased Implementation Order

1. **Phase 1 — Quick Usability & Architecture Hardening (No AI Dependencies, Zero Permission Expansion):**
   - Implement **1-Click "+ Fold Drifted Tabs"** in Side Panel & Live Desk.
   - Add **Pre-filled Entity Brief Drafts** (deterministic) + **Toolbar Badge Mode Switch** (tab count vs drift/alert count).
   - Simplify `OnboardingPage.tsx` (move palette picker out of first-run flow into Settings).
   - Add `playwright-core` real-Chromium unpacked extension E2E test suite covering install, discovery, grouping, workspace park, checkpoint rollback, and multi-window restore.

2. **Phase 2 — Privacy-First AI Provider Abstraction (`src/ai/`):**
   - Implement unified `AiProvider` interface supporting:
     - Chrome Built-in `LanguageModel` API (`Gemini Nano` detection)
     - Local Ollama adapter (optional runtime host permission)
     - BYO Gemini / OpenAI adapter (optional runtime host permission)
   - Implement `sanitizeTabsForAi()` strict token/query redactor + Settings UI (`Off by default` consent gate + Connection Test button).

3. **Phase 3 — Flagship Continuity AI Workflows:**
   - Ship **1-Click "Draft Brief"** (Save Modal & Popup) and **Smart Rescue for `Unsorted`** (strictly validated tab IDs).
   - Ship **30-Second Re-Entry Brief** inside `ResumeTaskModal.tsx` combining checkpoint diff + live drift + prior notes.
   - Add hybrid local BM25 + optional AI semantic fallback to `CommandPalette.tsx`.
