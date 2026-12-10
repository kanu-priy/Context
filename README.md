# Context

> **Come back to your work, not just your tabs.**  
> A local-first Chrome Extension (Manifest V3) for discovering cross-window browser tasks, tracking live drift, preserving intent notes, and resuming work safely.

---

## Product Overview

Most tab managers optimize for *dumping links* or *saving RAM*. When you return to a list of saved URLs days later, you still lose minutes reconstructing why each page was open, what you finished, and what you intended to do next—especially when related tabs leaked across multiple browser windows.

**Context** focuses on **cross-window task continuity & drift reconciliation**:

1. **Automatic cross-window discovery & clustering:** Transparent, deterministic rules (`similarity.ts` + `driftDetector.ts`) discover open tabs across all Chrome windows, cluster related work with plain-language explanations, keep ambiguous tabs visible in **Unsorted**, and learn from user locks, renames, merges, splits, and reassignments.
2. **Intent-first workspaces & threads:** Capture selected tabs, single groups, or entire sessions alongside focused prompts (**Where I left off** and **Next step**), organize groups into **Threads**, view **Context Map** relationships, or export a **Markdown Brief**.
3. **Journaled Resume & Re-Assembly:** Pre-flight inspection detects exact/possible live duplicates across open windows, supports **Separate copies**, **Skip already open**, or **Re-assemble into one window**, restores pinned state and Chrome native tab groups on demand, and persists `RestoreRun` journals so interrupted restores can recover cleanly.
4. **Checkpoints, Crash Guard & Local Recovery:** Immutable checkpoints with diff views, rolling MV3 `chrome.alarms` crash snapshots, 30-day soft-delete undo, JSON backup export/import, IndexedDB + `chrome.storage.local` storage. Zero accounts, zero remote servers, zero webpage content scraping, zero New Tab hijacking.

---

## Project Architecture

```text
docs/
  01-competitor-research.md          # Market & competitor audit
  02-positioning-and-differentiation.md
  03-mvp-spec-and-design-system.md
  04-final-product-architecture.md   # Surfaces, IA, functional & data architecture
  05-automatic-intelligence-specification.md
  06-complete-ux-ui-design.md        # 4 Studio themes, Light/Dark modes, screen specs, motion
  07-engineering-implementation-plan.md
  08-qa-and-validation-plan.md
  09-context-final-product-spec.md
  10-strategic-differentiation-review.md
  11-resume-task-interaction.md
  12-built-audit-and-roadmap.md      # Deep audit of built state & future AI/UX roadmap
public/
  manifest.json                      # Chrome Extension Manifest V3 (tabs, storage, sidePanel, tabGroups, alarms, commands)
  theme-boot.js                      # Zero-flash initial theme palette/polarity boot
  icons/                             # Generated PNG & SVG extension icons
scripts/
  generate-icons.mjs                 # Deterministic PNG icon generator
src/
  background/index.ts                # MV3 service worker (debounced tab events, rolling crash guard, commands)
  browser/
    chromeClient.ts                  # Safe wrappers over chrome.tabs, chrome.windows, chrome.tabGroups, sidePanel
    demoData.ts                      # Simulated preview tabs (strictly labeled outside extension runtime)
    inventoryStore.ts                # Incremental live tab event reconciliation
  grouping/
    similarity.ts                    # Deterministic multi-signal grouping, explanations, locks & corrections
  workspace/
    workspaceService.ts              # Workspaces, Threads, Checkpoints, Markdown brief export, Activity log
    driftDetector.ts                 # Cross-window dev entity extraction & live-vs-saved drift detection
    checkpointDiff.ts                # Added/removed/notes checkpoint comparison
    restoreService.ts                # Preflight inspection & durable journaled restoration engine
  storage/
    schema.ts                        # Versioned schema (v2), runtime validation, migrations, JSON export/import
    storageService.ts                # Serialized chrome.storage.local + localStorage fallback
    indexedDbClient.ts               # ContextVaultDB local IndexedDB mirror
  utils/
    id.ts, time.ts, url.ts           # UUIDs, timestamps, URL safety validation & canonicalization
  app/                               # Full Workspace App (index.html) + 4 Studio palettes (Light & Dark)
  popup/                             # Compact 360px toolbar popup (Ctrl+Shift+K) with quick park & resume
  sidepanel/                         # Chrome Side Panel live companion (Ctrl+Shift+L)
  landing/                           # Standalone product showcase page (landing.html)
  test/                              # Vitest + React Testing Library automated suites
```

---

## Setup & Development

### Prerequisites
- **Node.js** 20+
- **Google Chrome** (or Chromium-based browser supporting Manifest V3)

### Install Dependencies
```bash
npm install
```

### Typecheck, Lint, Test & Build
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

### Local Web Preview (Simulated Browser Data)
```bash
npm run dev
```
> **Note:** When opened in a standard browser tab via Vite (`npm run dev`), Chrome extension APIs (`chrome.tabs`, `chrome.windows`, `chrome.storage`) are unavailable. Context explicitly shows a **Preview mode** badge and uses simulated demo tabs so simulated data is never confused with real Chrome tabs.

---

## Local Installation & Chrome Testing Guide

1. Build the extension bundle:
   ```bash
   npm run build
   ```
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select `d:\Context\dist`.
5. Use the toolbar icon (`Ctrl+Shift+K` / `Cmd+Shift+K`) for the Popup, open the full Workspace App, or press `Ctrl+Shift+L` / `Cmd+Shift+L` for the docked Side Panel.

---

## Verification & Implementation Status

| Capability | Status |
| :--- | :--- |
| Full MV3 Extension UI (`index`, `popup`, `sidepanel`, `landing`), 4 Studio palettes (Light/Dark), Command Palette | **Implemented & verified** (`tsc --noEmit`, `eslint src`, `vite build`) |
| Live tab discovery, multi-signal clustering, locks/corrections, cross-window drift, journaled restore, recovery vault | **Implemented & tested** (`vitest run`: 9 files / 33+ unit & RTL integration specs with mocked Chrome APIs) |
| Live Chrome browser runtime verification | **Requires manual `Load unpacked` Chrome verification** (no automated headless Playwright browser test wired in CI yet) |
| Optional AI features (Semantic Unsorted clustering, Draft Brief, NL search) | **Designed & scoped in [12-built-audit-and-roadmap.md](docs/12-built-audit-and-roadmap.md)** (zero AI/cloud calls in v1.0.0) |
