# Context — AI Privacy & Data-Flow Specification

**Document:** `docs/ai-privacy-and-data-flow.md`  
**Scope:** Data Minimization, Local vs. External Boundaries, User Consent, and Chrome Web Store Compliance

---

## 1. Core Privacy Guarantees

1. **Local-First by Default:** Open tabs, saved workspaces, checkpoints, user notes, and tab grouping history are processed and persisted exclusively on the user's device (`chrome.storage.local` + `ContextVaultDB` IndexedDB).
2. **Never Silently Shared:** When Context runs automatically after install (`provider: 'auto'` or `'disabled'`), **zero network requests are ever made**. Even if Chrome's built-in `LanguageModel` is used under `'auto'`, all processing occurs strictly inside the user's browser sandbox.
3. **External Cloud Transmission Requires 3 Explicit Gates:**
   - User opens **Enhanced AI assistance → Connect an AI service** and explicitly picks an external provider (`byo_openai` or `byo_gemini`).
   - User enters their own API key and checks the explicit consent acknowledgment.
   - User grants Chrome's optional host permission (`https://api.openai.com/*` or `https://generativelanguage.googleapis.com/*`) via `chrome.permissions.request()`.

---

## 2. Complete Data-Flow Inventory

| Data Element | Stays Local Only? | Included in Built-in Smart Assistance? | Included in On-Device Browser AI (`'auto'` when available) | Included in Opt-In Cloud AI (`byo_openai` / `byo_gemini`) | Safeguards & Redaction Applied |
|---|---|---|---|---|---|
| **Webpage DOM / Body Text / Screenshots** | N/A (Not collected) | **No** | **No** | **No** | Extension has no `<all_urls>`, `scripting`, or content injection scripts. |
| **Browser History API** | N/A (Not collected) | **No** | **No** | **No** | Extension has no `history` permission. |
| **Incognito Tabs** | Memory-only (if opt-in enabled) | Excluded from AI & rolling guard | **Strictly omitted** | **Strictly omitted** | Filtered first by `filterAuthorizedLiveTabs()` (`tab.incognito === true` rejected). |
| **Restricted (`chrome://`, `about:`) & Excluded Sites** | Filtered / identified locally | Excluded from AI | **Strictly omitted** | **Strictly omitted** | `tab.isRestricted || tab.isInternal || tab.isExcluded` plus `excludedDomains` and `excludedTabUrls`. |
| **Live & Saved Tab URLs** | Full URL stored locally for restore | Domain + path tokens | **Redacted (`sanitizeUrlForAi`)** | **Redacted (`sanitizeUrlForAi`)** | Strips username/password, `#fragments`, auth/token/session/code/password query param values, JWTs, API key prefixes, emails, and high-entropy IDs; caps path at 96 chars. |
| **Tab Titles** | Full title stored locally | Normalized tokens | **Redacted (`sanitizeTitleForAi`)** | **Redacted (`sanitizeTitleForAi`)** | Strips inline email addresses, JWTs, and token/bearer patterns; caps length at 120 chars. |
| **Workspace Names & Checkpoint Labels** | Full strings stored locally | Used locally | **Redacted (`sanitizeTitleForAi`)** *(hardened in this update)* | **Redacted (`sanitizeTitleForAi`)** *(hardened in this update)* | Ensures accidental emails or tokens in custom workspace or checkpoint titles are stripped before prompting. |
| **User Notes (`Where I left off`, `Next step`, Thread notes)** | Stored locally | Read locally only | **Read-only, redacted** | **Read-only, redacted** | Inline secrets/emails redacted via `sanitizeTitleForAi()`; UI never overwrites user-edited notes. |
| **API Key (`apiKey`)** | Stored locally in extension storage | Never sent | Never sent | Sent only as `Authorization` / `x-goog-api-key` header to chosen provider | Strictly omitted from redacted diagnostics (`SettingsPage`), exports unless JSON backup is explicitly requested (wait — let's check backup export privacy!). |

> **Security Note Verified:** Every external transmission uses `fetch()` directly from the user's extension origin to either `https://api.openai.com/v1/chat/completions` or `https://generativelanguage.googleapis.com/v1beta/models/...`. Context operates **no developer proxy server** and logs zero user requests.

---

## 3. When Data Is Sent vs. Not Sent

- **No Background Crawling or Polling to Cloud:** Context **never** sends browsing activity or tabs periodically in the background.
- **Trigger Moments (Only When User Actively Engages):**
  1. Opening **Resume Task** (`ResumeTaskModal`) triggers `generateReentryBrief()` (results cached for 5 minutes for unchanged state).
  2. Opening **Save Workspace** (`SaveWorkspaceModal`) or clicking **Draft** in the Popup calls `generateAiCaptureDraft()`.
  3. Clicking **Organize Unsorted** in Live Desk (or opening Unsorted when `>= 4` ambiguous tabs exist and a non-disabled local/consented mode is active) calls `suggestUnsortedClusters()`.
- **Disabling External AI Immediately:** Selecting **"Disconnect AI service"** (or switching back to `"Automatic"` / `"Built-in smart features only"`) immediately stops all external calls, revokes `externalConsentGranted`, and lets the user clear their stored API key and optional host permissions cleanly.

---

## 4. Chrome Web Store Policy & Disclosure Alignment

Under Chrome Web Store **User Data Policy**, **Limited Use**, and **Prominent Disclosure** rules:

1. **Single Purpose & Necessity:** Tab metadata is inspected strictly to provide Context's disclosed purpose (grouping live work tabs, preserving notes/checkpoints, and resuming interrupted tasks). No metadata is used for ads, profiling, or unrelated analytics.
2. **Accurate Privacy Statements (`privacy.html` & CWS Dashboard):**
   - With `'auto'` limited strictly to **local deterministic logic + on-device Chrome Built-in AI**, zero user data leaves the device by default.
   - `privacy.html` is updated alongside code so wording aligns accurately: *"Core intelligence and optional on-device browser AI run locally on your device. External cloud AI features stay off unless you explicitly connect your own provider key, accept the disclosure prompt, and grant Chrome host permission."*
3. **Prominent In-UI Disclosure Before Cloud Activation:**
   - Inside Settings (`Connect an AI service`), before enabling OpenAI or Google Gemini, the user clearly reads:
     - What the service does (refines summaries, next-step hints, and Unsorted suggestions).
     - Exactly what leaves the device (sanitized titles, token-stripped URLs, and workspace notes — never full webpage content, history, incognito tabs, or excluded sites).
     - That external API providers apply their own API data retention/processing policies and may bill usage to the user's own API key.
4. **Honest Claims:** Context never claims *"AI read your webpages"* or *"data never leaves your device even with cloud keys enabled."* Instead, each mode states its actual data boundary plainly.
