# Context

> **Come back to your work, not just your tabs.**  
> A local-first Chrome Extension (Manifest V3) for preserving and resuming unfinished browser tasks.

---

## Product Overview

Most tab managers optimize for *dumping links* or *saving RAM*. When you return to a list of saved URLs days later, you still lose minutes reconstructing why each page was open, what you finished, and what you intended to do next.

**Context** focuses strictly on the **pause-and-resume loop** of unfinished browser work:

1. **Identify related tabs:** Transparent, deterministic rules highlight open tabs belonging to the same task—and explain *why*—without automatically moving or closing anything.
2. **Save as a workspace:** Capture selected tabs with two focused human notes: **Where I left off** and **Next step**.
3. **Resume reliably:** Reopen saved tabs in order (preserving pinned state) into a clean dedicated window without touching unrelated windows, and report any invalid or failed URLs individually.
4. **Local-first privacy:** Data lives in `chrome.storage.local`. Zero accounts, zero remote servers, zero content scripts, zero New Tab page hijacking.

---

## Project Architecture

```text
docs/
  01-competitor-research.md          # Market & competitor analysis (Dec 2026)
  02-positioning-and-differentiation.md
  03-mvp-spec-and-design-system.md   # Schema, grouping rules, UI tokens & validation plan
public/
  manifest.json                      # Chrome Extension Manifest V3
  icons/                             # Generated PNG/SVG extension icons
scripts/
  generate-icons.mjs                 # Deterministic PNG icon generator
src/
  background/index.ts                # Stateless MV3 service worker (install onboarding + restore routing)
  browser/
    chromeClient.ts                  # Safe wrapper over chrome.tabs, chrome.windows, chrome.permissions
    demoData.ts                      # Preview-mode simulated tabs (only outside Chrome extension runtime)
  storage/
    schema.ts                        # Versioned schema (v1), runtime validation, migration, JSON export/import
    storageService.ts                # Serialized chrome.storage.local + localStorage preview adapter
  grouping/
    similarity.ts                    # Transparent deterministic multi-signal grouping + duplicate detection
  workspace/
    workspaceService.ts              # Immutable workspace & tab CRUD operations
    restoreService.ts                # Non-destructive, failure-resilient tab restoration
  utils/
    id.ts, time.ts, url.ts           # UUIDs, relative timestamps, URL safety validation & canonicalization
  app/
    components/                      # Sidebar, TabRow, SuggestionBanner, Modals, RestoreBanner, EmptyState
    pages/                           # Onboarding, CurrentTabs, Workspaces, WorkspaceDetail, Settings
    hooks/useContextApp.tsx          # Central state provider
    styles/tokens.css, global.css    # Light-first editorial design system + dark mode
  popup/
    PopupApp.tsx, popup.css          # Compact 360px toolbar popup (quick save & quick resume)
  test/                              # Vitest + React Testing Library suites
```

---

## Setup & Development

### Prerequisites
- **Node.js** 20+ (`v22.23.5` tested)
- **Google Chrome** (or Chromium-based browser supporting Manifest V3)

### Install Dependencies
```bash
npm install
```

### Run Tests & Typecheck
```bash
npm test
npm run typecheck
```

### Build the Chrome Extension (`dist/`)
```bash
npm run build
```

### Local Web Preview (Simulated Browser Data)
```bash
npm run dev
```
> **Note:** When opened in a standard browser tab via Vite (`npm run dev`), `chrome.tabs` and `chrome.storage` are unavailable. Context explicitly displays a **Preview mode** badge and uses simulated browser tabs so simulated data is never confused with live Chrome tabs.

---

## Local Installation & Chrome Testing Guide

1. Build the extension bundle:
   ```bash
   npm run build
   ```
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the `d:\Context\dist` directory.
5. **Test Acceptance Checklist:**
   - **Onboarding:** On install, Context opens `index.html` showing the 3-step guide and plain-language permissions summary (`Tabs` + `Local Storage`).
   - **Live Tab Reading:** Open several tabs (e.g., a careers page, job listing, engineering blog, recruiter LinkedIn, plus unrelated tabs like music/docs). Click the Context toolbar icon or open **Current Tabs** and confirm real Chrome tabs appear with zero Preview Mode badge.
   - **Smart Grouping:** Verify Context suggests the related group with an explanation of shared keywords/workflow signals and leaves unrelated tabs separate.
   - **Save & Persistence:** Select 6 tabs, add *Where I left off* and *Next step* notes, and save. Completely quit and reopen Chrome, then confirm the workspace remains in **My Workspaces**.
   - **Resume & Isolation:** Open the workspace detail and click **Resume workspace**. Confirm tabs open in saved order (pinned tabs first) in a dedicated new window while existing windows remain untouched.
   - **Failure Handling & Privacy:** In **Settings**, export a JSON backup, edit an exported JSON file to include a blocked URL (e.g., `javascript:alert(1)`) or test invalid URL handling, re-import, and verify valid tabs still restore while failed URLs are clearly listed.

---

## Verification & Implementation Status

| Capability | Status |
| :--- | :--- |
| Competitor research, positioning & MVP spec (`docs/`) | **Implemented and documented** (Dec 5, 2026 web research) |
| Editorial light/dark UI & all 6 screens + error/empty states | **Implemented and tested** (Vitest + RTL with mocked Chrome APIs) |
| Chrome Extension Manifest V3 build (`dist/`) | **Implemented and built** (`tsc --noEmit` + `vite build` succeeded) |
| Live Chrome API integration (`tabs`, `windows`, `storage`, `permissions`) | **Implemented; tested via Vitest Chrome API mocks — requires manual `Load unpacked` verification in desktop Chrome** |
| Local web preview mode (`vite dev`) | **Simulated for preview** (explicitly badged in UI) |
| Future scope (cloud sync, optional AI, sharing) | **Not implemented** (deliberately excluded from MVP) |
