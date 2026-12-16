# Context

> **Come back to your work, not just your tabs.**  
> A local-first Chrome Extension (Manifest V3) for discovering cross-window browser tasks, tracking live drift, preserving intent notes, and resuming work safely.

---

## Product Overview

Most tab managers optimize for *dumping links* or *saving RAM*. When you return to a list of saved URLs days later, you still lose minutes reconstructing why each page was open, what you finished, and what you intended to do next—especially when related tabs leaked across multiple browser windows.

**Context** focuses on **cross-window task continuity & drift reconciliation**:

1. **Automatic cross-window discovery & clustering:** Transparent, deterministic rules (`similarity.ts` + `driftDetector.ts`) discover open tabs across all Chrome windows, cluster related work with plain-language explanations, keep ambiguous tabs visible in **Unsorted**, and learn from user locks, renames, merges, splits, dismissals, single-URL exclusions, and reassignments.
2. **Intent-first workspaces, Durable Park & AI assistance:** Capture selected tabs, single groups, or entire sessions alongside focused prompts (**Where I left off** and **Next step**), organize groups into **Threads**, manage live tabs cleanly inside **Workspace Studio**, export a **Markdown Brief**, **Park** tasks with durable crash-safe **Undo Park**, and optionally draft notes or generate an evidence-backed **Re-entry Brief** (`src/ai/`) with deterministic offline fallback. *(Note: Spatial Context Map visualization is deferred beyond v1.0.0.)*
3. **Group-Preserving Restoration & Re-Assembly:** Pre-flight inspection detects exact/possible live duplicates across open windows, defaults to **Preserve saved grouping** (recreating each saved Thread as a named, colored native Chrome Tab Group with a post-restore **Thread & Tab Group Verification Report**), alongside **Plain tabs** and **Original windows** modes plus **Separate copies**, **Skip already open**, or **Re-assemble** duplicate handling and durable `RestoreRun` recovery journals.
4. **Checkpoints, Crash Guard & Honest Backup Health:** Immutable checkpoints with diff views, rolling MV3 `chrome.alarms` crash snapshots, 30-day soft-delete undo, Merge/Replace JSON backup import/export, IndexedDB (`ContextVaultDB`) + `chrome.storage.local` storage, and a truthful **Storage & Backup Health** panel separating local snapshots from portable exports. Zero accounts, zero remote servers, zero webpage content scraping, zero New Tab hijacking.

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
  13-release-verification-and-ai-guide.md # Final release verification scope & AI provider setup
public/
  manifest.json                      # Chrome Extension Manifest V3 (tabs, storage, sidePanel, tabGroups, alarms, commands)
  theme-boot.js                      # Zero-flash initial theme palette/polarity/density boot
  icons/                             # Generated PNG & SVG extension icons
scripts/
  generate-icons.mjs                 # Deterministic PNG icon generator
  e2e-extension.mjs                  # Playwright-core Chromium/Edge MV3 real-browser E2E & screenshot runner
src/
  ai/                                # Privacy-first AI subsystem (redaction, context builder, provider adapter, ID validation, offline fallback)
  background/index.ts                # MV3 service worker (debounced tab events, rolling crash guard, commands)
  browser/
    chromeClient.ts                  # Safe wrappers over chrome.tabs, chrome.windows, chrome.tabGroups, sidePanel
    demoData.ts                      # Simulated preview tabs (strictly labeled outside extension runtime)
    inventoryStore.ts                # Incremental live tab event reconciliation
  grouping/
    similarity.ts                    # Deterministic multi-signal grouping, explanations, locks, exclusions & corrections
  workspace/
    workspaceService.ts              # Workspaces, Threads, Checkpoints, Park journals, Markdown brief, Activity log
    driftDetector.ts                 # Cross-window dev entity extraction & live-vs-saved drift detection
    checkpointDiff.ts                # Added/removed/notes checkpoint comparison
    restoreService.ts                # Preflight inspection, Group-Preserving restore, Undo Park & durable RestoreRun journals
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

### Typecheck, Lint, Test, Build & Real Extension E2E
```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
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
| Full MV3 Extension UI (`index`, `popup`, `sidepanel`, `landing`), 4 Studio palettes (Light/Dark), Comfortable/Compact density, Command Palette | **Implemented & verified** (`tsc --noEmit`, `eslint src`, `vite build`, real Edge Chromium MV3 E2E) |
| Live tab discovery, multi-signal clustering, locks/exclusions/corrections, Park & Undo Park, Group-Preserving native `chrome.tabGroups` restore, Recovery Health, full browser restart persistence | **Implemented & verified** in both Vitest (`10` files / `42` specs including 50/100/250/500-tab scale) and real Microsoft Edge Chromium MV3 runtime (`npm run test:e2e`, `11/11` steps across 2 windows + restart) |
| Optional Privacy-First AI (`src/ai/` Re-entry Brief & Capture Drafts) | **Deterministic offline path, URL token redaction, external consent gate, and strict evidence ID validation verified** (`releaseFeatures.test.ts` + Edge E2E); live external OpenAI/Gemini/Ollama/Chrome `LanguageModel` endpoints require user configuration & credentials in **Settings** (`docs/13-release-verification-and-ai-guide.md`) |
