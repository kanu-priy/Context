# Context — Release Verification Report & Optional AI Setup Guide

## 1. AI Provider Setup Instructions (100% Optional)

Context works completely offline without any AI provider or account. If you want AI-drafted capture notes (**Draft with AI**) or enriched **AI Re-entry Briefs** during task resumption, open **Settings -> AI Assistant (Optional & Privacy-First)** and choose one of the supported adapters (`src/ai/aiProvider.ts`):

| Provider Mode | Where Inference Runs | Setup Steps | External Network Calls |
| :--- | :--- | :--- | :--- |
| `disabled` (Default) | Local deterministic engine | None | Zero |
| `chrome_builtin` | On-device via Chrome `LanguageModel` API | Requires a Chrome version & hardware with Chrome Built-in Prompt API enabled (`chrome://flags/#prompt-api-for-gemini-nano`) | Zero |
| `local_ollama` | Local Ollama HTTP server | Install/run Ollama (`http://localhost:11434`), pull a small model (e.g., `llama3.2`), select **Local Ollama** | Local loopback only (`localhost`) |
| `byo_openai` | OpenAI HTTPS API | Paste your API key locally (stored in `chrome.storage.local`), optionally set model (`gpt-4o-mini`), and explicitly tick the transmission consent checkbox | Only on explicit user button click after consent |
| `byo_gemini` | Google Gemini API | Paste your API key locally, optionally set model (`gemini-2.0-flash`), and explicitly tick the transmission consent checkbox | Only on explicit user button click after consent |

### Enforced AI Privacy & Reliability Guardrails
1. **Strict Filtering (`src/ai/privacyFilter.ts`):** Incognito tabs, restricted browser URLs (`chrome://`), excluded domains, and excluded individual tab URLs are dropped before context packets are constructed.
2. **Sensitive URL Redaction:** Query values for keys matching `token`, `auth`, `code`, `key`, `secret`, `session`, `sig`, `password`, `oauth`, `jwt`, `cookie`, `email`, and `user`, plus URL credentials and `#fragments`, are stripped (`[redacted]`).
3. **Structured Citation Validation (`src/ai/validation.ts`):** AI Re-entry Brief outputs must return strict JSON. Any cited `sourceId` not present in the authorized workspace context packet is rejected so fabricated references cannot surface as verified facts.
4. **Non-Destructive Guarantee:** AI never creates, closes, or regroups Chrome tabs and never overwrites existing user-authored **Where I left off** or **Next step** notes. Any timeout, unsupported browser API, or malformed JSON seamlessly falls back to the deterministic brief (`buildDeterministicReentryBrief` / `buildDeterministicCaptureDraft`).

---

## 2. Release Build & Verification Breakdown

### Already Implemented & Verified
- Core tab discovery (`src/browser/chromeClient.ts`, `src/background/index.ts`)
- Multi-signal grouping & correction persistence (`src/grouping/similarity.ts`)
- Workspace library, Threads, Notes, Checkpoints & diffs, Context Map, Recovery soft-delete & crash guard, Popup, Side Panel, and 4 light/dark palettes

### Newly Implemented & Verified
- **Durable Park + Idempotent Undo Park** (`recordParkOperationInStore`, `markParkOperationUndoneInStore`, `undoParkOperation`) across App, Recovery, Popup & Side Panel — verified in Vitest (`releaseFeatures.test.ts`) AND real Edge Chromium MV3 runtime (`npm run test:e2e`)
- **Group-Preserving Workspace Restoration** (`preserve_grouping` default with per-Thread Chrome Tab Groups, preserved names/colors/pin separation, and `threadVerificationReport`; plus `plain_tabs` and `original_windows`) — verified in Vitest AND real Edge Chromium `chrome.tabGroups.query({})`
- **Exclude Individual Tab URL, Dismiss Auto-Group, Add to Existing Workspace, Undo Correction & Fold Drifted Tabs** — verified in `releaseFeatures.test.ts` and UI components
- **Truthful Backup & Storage Health Panel** (`getBackupHealthReport`) + Merge/Replace JSON import modes — verified in `releaseFeatures.test.ts` and real Edge `Recovery` screenshot (`v2-07-recovery-health.png`)
- **Redesigned Content-First Studio UI** (compact Live Desk header, collapsible Group Inspector, scannable Workspace Collection List, Context Map zoom/pan & spacing fix, Comfortable/Compact UI density, streamlined Popup & Side Panel) — inspected visually across `v2-01` through `v2-10`

#### Implemented / Partially Verified (External Providers & Browser Scale)
- **External & On-Device Model Calls (`byo_openai`, `byo_gemini`, `local_ollama`, `chrome_builtin`):** URL sanitization, incognito/exclusion filtering, consent gating, strict citation validation, mocked `LanguageModel` / `fetch` completions, and offline deterministic fallback passed automated Vitest suites (`releaseFeatures.test.ts`); live API inference against remote OpenAI/Gemini servers, local Ollama daemon, or Chrome Canary `LanguageModel` requires user credentials or local runtime configuration in **Settings**.
- **Scale Benchmarks (50 / 100 / 250 / 500 tabs & 50 workspaces / 25 checkpoints):** Verified via synthetic multi-window clustering & schema integrity tests in Vitest (`releaseFeatures.test.ts`, `discoveryAndScale.test.ts`, `blueprintV2Features.test.ts`); real Edge E2E verified 2-window multi-origin discovery, Park/Undo Park, native `chrome.tabGroups` restoration, Popup, Side Panel, and full Chromium restart persistence (`11/11` steps).
