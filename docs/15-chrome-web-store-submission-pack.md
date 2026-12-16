# Context v1.0.0 — Chrome Web Store Submission Pack & Launch Guide

> **Tagline:** *Come back to your work, not just your tabs.*  
> **Version:** `1.0.0` (Manifest V3)

---

## 1. Chrome Web Store Short Description (`<= 132 characters`)

> Save unfinished browser work with your "Where I left off" notes, automatic topic grouping, and safe Chrome Tab Group restoration.

*(Length: 127 characters)*

---

## 2. Full Store Description

**Context** helps developers, researchers, and everyday knowledge workers step away from complex multi-window browsing tasks and return right where they stopped—without digging through cold URL lists or hundreds of unnamed bookmarks.

### Core Workflow: Discover → Save / Park → Continue → Detect Drift → Resume

1. **Automatic Live Desk Discovery:** Automatically inspects accessible open tabs across your normal Chrome windows and organizes related work into explainable topic clusters—keeping ambiguous pages visible in **Unsorted**. Never replaces your New Tab page and never mutates your live tabs automatically.
2. **Intent-First Workspaces & Resumption Briefs:** Save one detected group, multiple groups as Threads, or manually checked tabs alongside two clear prompts: **Where I left off** and **Next step**.
3. **Durable Park & Idempotent Undo Park:** Close saved task tabs cleanly to clear mental clutter without touching unrelated windows. Reopen them safely anytime from **Undo Park** or **Recovery**—skipping tabs you already reopened.
4. **Cross-Window Drift Detection & Re-Assembly:** Open a saved workspace later or use the Chrome **Side Panel** (`Ctrl+Shift+L`) to spot newly opened matching tabs scattered across windows and **Fold** them into your workspace in one click.
5. **Group-Preserving Task Restoration:** Preview saved tabs before opening, review exact/possible open duplicates across windows, and restore into a clean window recreating every saved **Thread** as a named, colored native **Chrome Tab Group** (plus Plain Tabs and Original Windows options).
6. **Checkpoints, Crash Recovery & Local Backups:** Capture immutable workspace checkpoints with visual diffs, rolling local crash snapshots, 30-day soft-delete undo, and portable JSON backup export/import—all stored 100% locally on your device.
7. **Privacy-First Optional AI Assistance (Disabled by Default):** Context works completely offline without an account or API key. If you choose to enable Chrome Built-in AI, local Ollama, or your own OpenAI/Gemini key, URLs are stripped of sensitive query parameters, path secrets, emails, and tokens before leaving Context, and incognito/excluded tabs are strictly omitted.

---

## 3. Permissions Justification (For Chrome Web Store Review)

| Manifest Permission | Type | Exact Purpose & User Control |
| :--- | :--- | :--- |
| `tabs` | Required | Discovers open tab titles, URLs, pinned state, and window indices across normal windows for Live Desk grouping, duplicate detection, selective Park closing, and Resume restoration. |
| `storage` | Required | Persists user Workspaces, Threads, notes, Checkpoints, group corrections, Recovery snapshots, and settings locally in `chrome.storage.local` and ephemeral session state in `chrome.storage.session`. |
| `unlimitedStorage` | Required | Prevents data loss when users store dozens of Workspaces and immutable Checkpoints over months of work. |
| `sidePanel` | Required | Powers the optional docked Chrome Side Panel companion (`Ctrl+Shift+L`) for viewing live clusters and editing Resumption Brief notes alongside active browsing. |
| `tabGroups` | Required | Rebuilds saved Workspace Threads into native named, colored Chrome Tab Groups during restoration (`Preserve saved grouping`) or explicit `Group in Chrome` actions. |
| `alarms` | Required | Runs a lightweight 2-minute MV3 rolling crash-guard alarm to capture non-incognito open tab snapshots locally in Recovery. |
| `http://localhost/*`, `http://127.0.0.1/*`, `https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*` | `optional_host_permissions` | **Never granted on install.** Requested dynamically via `chrome.permissions.request` only if the user explicitly enables optional Local Ollama or Bring-Your-Own OpenAI/Gemini AI assistance in Settings and clicks **Grant host access & test AI connection**. |

---

## 4. Chrome Web Store Privacy Disclosures Checklist

- **Account Required?** No. Zero account, login, or backend server exists.
- **Data Collection:** Context collects **zero telemetry, analytics, browsing history, or webpage body content**.
- **Storage Location:** All workspaces, checkpoints, group corrections, notes, and recovery records stay locally inside `chrome.storage.local` + `ContextVaultDB` IndexedDB.
- **Incognito Handling:** Spanning incognito discovery is disabled by default (`incognitoOptIn: false`). Incognito tabs are strictly excluded from rolling crash-guard snapshots and all AI prompts.
- **Optional External AI Transmission:** Off by default (`provider: 'disabled'`). Enabling cloud providers requires explicit API key entry, an explicit consent checkbox, and runtime optional host permission approval.
- **User Data Controls:** Users can exclude specific domains or individual URLs, pause discovery anytime, export/import portable JSON backups, or permanently delete all local data from **Settings**.
- **Privacy Policy Page:** Bundled as standalone [privacy.html](file:///d:/Context/privacy.html) inside `dist/privacy.html` and routed at `/privacy` / `/privacy.html` on hosted web deployments (`vercel.json` / `netlify.toml`) so you have a ready-to-paste public Privacy Policy URL for Chrome Web Store submission.

---

## 5. Store Screenshot Checklist (`1280×800` or `640×400`)

1. `01-live-desk.png` — Live Desk showing multi-window automatic topic clusters, confidence & reasons, Unsorted section, and collapsible Group Inspector.
2. `02-workspaces-library.png` — My Workspaces searchable library with Status pills (`Active`, `Paused`), live drift notice (`Fold +N drifted tabs`), and Next step previews.
3. `03-resume-preflight-reentry.png` — Resume Task modal showing the evidence-backed **Re-entry Brief**, checkpoint selector, duplicate inspection, and **Preserve saved grouping** options.
4. `04-native-tab-groups-verification.png` — Completion summary + **Thread & Tab Group Verification Report** confirming restored Chrome Tab Groups.
5. `05-popup-and-sidepanel.png` — Quick Toolbar Popup (`360px`) and Docked Side Panel companion showing Resumption Brief + live clusters.

*(Note: Regenerated MV3 runtime captures are available in the workspace artifact `snapshots/` directory.)*

---

## 6. Release Notes — v1.0.0

- **Initial Release Candidate (`v1.0.0`)**
- Automatic cross-window tab discovery with explainable multi-signal grouping, Unsorted smart rescue, and persistent manual corrections (`Lock`, `Rename`, `Split`, `Merge`, `Dismiss`, `Exclude tab/domain`).
- Intentional Workspace Capture (`Where I left off` + `Next step`), multi-thread grouping, durable **Park Task**, and crash-safe idempotent **Undo Park**.
- Live cross-window drift detection and 1-click **Fold drifted tabs**.
- Group-Preserving Workspace Restoration recreating Threads as native Chrome Tab Groups with verification reporting, duplicate inspection, and interrupted restoration recovery.
- Immutable Checkpoints with diff comparison, 30-day soft-delete Recovery Vault, Merge/Replace JSON backup import (with recoverable pre-replace safety backups), and truthful **Storage & Backup Health**.
- Optional privacy-first AI assistance (**Re-entry Brief** & **Draft with AI**) supporting Chrome Built-in AI, Local Ollama, and BYO OpenAI/Gemini with strict privacy redaction and offline deterministic fallback.
- Four complete Light/Dark visual themes (**Studio**, **Orbit**, **Greenhouse**, **Archive**) and Comfortable/Compact density.
- Interactive first-run onboarding guide (revisitable non-destructively from Settings) and signup-free **Help, Feedback & Redacted Diagnostics**.
- *(Note: Spatial Context Map visualization is deferred beyond v1.0.0.)*

**Verified Release Package:** `d:\Context\context-extension-v1.0.0.zip` (`705,873` bytes, `35` production entries, verified cleanly via extracted ZIP Chrome Stable E2E `11/11` and `53/53` Vitest specs).

---

## 7. Installation & Troubleshooting Guide

### Installing Unpacked Build Locally (`d:\Context\dist`)
1. Run `npm install && npm run build` (or unzip `context-extension-v1.0.0.zip`).
2. Open **Google Chrome** and visit `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select `d:\Context\dist` (or the unzipped folder).
5. Pin **Context** to your Chrome toolbar. Press `Ctrl+Shift+K` (`Cmd+Shift+K` on Mac) for Popup or `Ctrl+Shift+L` (`Cmd+Shift+L` on Mac) for Side Panel.

### Troubleshooting
- **Browser shows "Preview mode":** You opened `http://localhost:5173/` as a standard web page where `chrome.tabs` APIs are unavailable. Load `dist/` via `chrome://extensions` for live tab integration.
- **Native Chrome Tab Groups unavailable:** Verify your browser supports `chrome.tabGroups`. Context automatically opens your tabs in order and preserves Thread metadata internally without blocking restoration.
- **Optional AI Test Connection fails:** Confirm Ollama is running locally (`OLLAMA_ORIGINS=*`) or verify your API key, consent checkbox, and Chrome host permission prompt in **Settings**. Core Context features remain 100% functional offline.
- **Storage quota warning:** Export a portable JSON backup in **Recovery -> Export Backup** and prune old unpinned checkpoints or deleted bin entries.
