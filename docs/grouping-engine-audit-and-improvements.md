# Context — Semantic Grouping Engine Audit & Improvements

**Date:** December 16, 2026  
**Audited & Updated Files:** `src/browser/chromeClient.ts`, `src/browser/inventoryStore.ts`, `src/grouping/identifiers.ts`, `src/grouping/similarity.ts`, `src/app/hooks/useContextApp.tsx`, `src/app/components/AutoGroupCard.tsx`, `src/app/pages/CurrentTabsPage.tsx`, `src/test/groupingEvaluation.test.ts`

---

## 1. End-to-End Pipeline Audit (Inspected Code References)

1. **Tab Discovery (`src/browser/chromeClient.ts`, `src/background/index.ts`):**
   - `queryCurrentTabs()` queries `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })`, fetches `chrome.tabGroups.query({})` for native group titles/colors, filters restricted internal URLs (`describeRestrictedTab`), and maps permitted metadata (`chromeTabId`, `openerTabId`, `windowId`, `windowIndex`, `title`, `url`, `domain`, `faviconUrl`, `position`, `pinned`, `active`, `nativeGroupId`, `nativeGroupTitle`).
   - `LiveTabInventory` (`src/browser/inventoryStore.ts`) handles incremental tab creation, navigation updates, moves, and closures while preserving `firstSeenAt` and `lastActivatedAt`.
2. **Feature Extraction & Normalisation (`src/grouping/identifiers.ts`):**
   - `extractTabFeatures(tab)` normalizes URLs (`normalizeUrlForComparison` strips tracking query parameters and trailing slashes), computes `registrableDomain`, classifies search engines / mail portals / auth pages / incomplete loading placeholders, and extracts structured entities (`github_repo`, `github_item`, `ticket`, `localhost`, `gdoc`, `figma`, `notion`, `ai_chat`, `preview`, `doc_project`).
3. **Similarity Calculation & Bounded Clustering (`src/grouping/similarity.ts`):**
   - `classifyLiveTabs(allTabs, existingWorkspaces, corrections, previousResult)` applies `lockedGroups` and `tabAssignments` first, builds inverted index buckets, evaluates `scoreTabPair()` with explicit conflict gates, and runs cohesion-bounded clustering (`canNodeJoinCluster`, `canMergeClusters`) with `1.2`-point switching hysteresis (`HYSTERESIS_SWITCH_MARGIN`).
4. **UI Presentation & User Corrections (`src/app/hooks/useContextApp.tsx`, `CurrentTabsPage.tsx`, `AutoGroupCard.tsx`):**
   - Re-clustering runs in `useEffect` only when tab structure (`liveStructureKey`), workspaces, or corrections change—skipping pure tab-focus switches. Users retain full `Lock`, `Rename`, `Split`, `Merge`, `Dismiss`, `Move`, `Exclude`, `Undo edit`, and `Pause/Resume` controls persisted locally in `chrome.storage.local` + `ContextVaultDB`.

---

## 2. Root Causes Identified in the Existing Implementation

| Root Cause | Affected Behavior | Code Location |
| :--- | :--- | :--- |
| **1. Generic abstract nouns weighted identically to project keywords** | Words like `"context"`, `"project"`, `"development"`, `"research"`, `"plan"`, `"update"` counted as full keyword hits (`2 tokens = +3.5 >= 2.65`), merging unrelated articles (Example C). | `STOP_WORDS` / `addWordTokens` in `src/grouping/identifiers.ts` |
| **2. CI/email notification repo references missed; Gmail tokens leaked into group names** | Mail alerts like `"[acme/Context] Run failed - user@gmail.com - Gmail"` lacked bracketed `owner/repo` extraction and didn't strip `gmail` / `mail` / handle suffixes, causing names like `"Gmail"` instead of the project identity. | `extractTabFeatures()` in `src/grouping/identifiers.ts` |
| **3. Oversized Chrome native Tab Groups & noisy `nativeGroupTitle` fallback** | Mixed browser tab groups (e.g., `"Chatgpt Bing"` with 10+ multi-domain tabs) overrode conflict checks via `nativeGroupLinked` AND copied `"Chatgpt Bing"` back into `buildSuggestedName()`. | `scoreTabPair()` & `buildSuggestedName()` in `src/grouping/similarity.ts` |
| **4. Generic naming concatenation (`toTitleCase(tok0) + toTitleCase(tok1)`)** | Produced names like `"Kanu Priy"`, `"Context Kanu"`, or `<domain> Session` instead of task/project identities (`"Context Development"`, `"LeetCode Practice"`, `"Related Tabs"`). | `buildSuggestedName()` in `src/grouping/similarity.ts` |
| **5. `leetcode.com` domain inflation** | Different LeetCode problems (`Two Sum` vs `LRU Cache`) received both `+1.7` domain family bonus and `+1.4` coding practice bonus, inflating different problems to `high` confidence instead of `medium` (`Suggested`). | `GENERIC_PORTAL_DOMAINS` in `src/grouping/identifiers.ts` |

---

## 3. Changes Made and Why

1. **Separated Specific Keywords (`tokens`) vs. Generic Abstract Terms (`genericTokens`):**
   - Added `GENERIC_TOPIC_WORDS` (`context`, `project`, `development`, `engineering`, `workflow`, `plan`, `research`, `review`, `frontend`, `backend`, `problems`, etc.) in `src/grouping/identifiers.ts`.
   - Capped shared `genericTokens` contribution in `scoreTabPair()` at `min(0.9, n * 0.35)` without incrementing `signalCategories`, preventing unrelated tabs sharing abstract English nouns from grouping on keywords alone.
2. **Bracketed Repository & GitHub Pages Detection Without Content Scraping:**
   - Added `BRACKET_REPO_REGEX` (`[owner/repo]`) and `*.github.io/<repo>` extraction in `identifiers.ts` preserving project display casing (`displayName`, e.g. `"Context"`), plus stripped email handle suffixes (`- user@gmail.com - Gmail`) and added mail portal terms (`gmail`, `outlook`, `mail`, `inbox`, `sent`) to `STOP_WORDS`.
   - Added conflict separation (`hasConflict = true`) between unrelated email threads lacking shared repo, ticket, or `>= 2` specific tokens.
3. **Evidence-First Group Naming Helper (`buildSuggestedName` in `src/grouping/similarity.ts`):**
   - Strict priority order decoupled from clustering:
     1. Sticky cohesive Chrome native title (only if small cohesive group and not on `DISALLOWED_GROUP_NAME_WORDS`).
     2. Ticket/issue key (`ENG-412 · OAuth Refresh`).
     3. Repository project name (`<RepoTitle> Development` across code/PRs/CI/docs/mail alerts, or `<RepoTitle> · <Subtopic>` for tight feature sub-tasks).
     4. Workflow-grounded labels (`LeetCode Practice`, `<Company> Job Research` / `Job Application Research`, `<Dest> Trip Plan`).
     5. Specific shared topic keywords or technical docs development.
     6. Saved Workspace name or neutral **`Related Tabs`** fallback (never concatenated site titles or `"<domain> Session"`).
4. **Calibrated `leetcode.com` Portal Confidence:**
   - Added `'leetcode.com'` to `GENERIC_PORTAL_DOMAINS` and tuned `isCodingPracticePair` (`+1.25`), clustering multi-problem LeetCode practice accurately under **`LeetCode Practice`** with calibrated **`medium` (`Suggested`)** confidence.

---

## 4. Before-and-After Examples

| Scenario | Before Upgrade | After Upgrade |
| :--- | :--- | :--- |
| **Repo + Issues + CI + GitHub Pages Docs + Gmail CI Alert across 3 windows** (`acme/Context`) | Split Gmail/repo or named `"Context Kanu"` / `"Kanupriyakv Gmail"` | One cohesive **`Context Development`** group (`high` confidence) linking repo, issue `#128`, CI run `#45`, docs, and Gmail CI alert—never named Gmail |
| **Unrelated repositories on `github.com`** (`acme/Context` + `vercel/next.js`) | Stayed separate (`repo` conflict), unless bridged by generic word `"context"` | Strictly isolated (`0` cross-repo merges; `"next.js"` outlier `"Using Context API"` stays in **Unsorted**) |
| **Two tabs sharing generic words** (`"Context Switching in Team Development"` + `"Software Project Development Plan"`) | Auto-merged (`+3.5` from `context` + `project` + `development`) | Total score `0.9 < 2.65` -> both remain **Unsorted** |
| **10-tab `"Chatgpt Bing"` native mixed screenshot mix** | Merged into `"Chatgpt Bing"` | Broken apart; Bing searches (`spotify` vs `chatgpt`), unrelated AI chats, and unrelated Gmail stay **Unsorted** |
| **Two different LeetCode problems** (`Two Sum` + `LRU Cache`) | Named `"Problems Leetcode"` with overstated `high` confidence | Named **`LeetCode Practice`** with calibrated **`medium` (`Suggested`)** confidence |
| **Unrelated Gmail tab alongside CI email** (`"Lunch reservation Friday"`) | Risked domain clustering or polluted title | Isolated cleanly in **Unsorted** via `isMailPage` conflict gate |

---

## 5. Verification Results (Run After Final Code Edit)

- **TypeScript (`npm run typecheck`):** **PASS** (`0` errors)
- **ESLint (`npm run lint`):** **PASS** (`0` errors, `0` warnings)
- **Vitest Suite (`npm test`):** **PASS** — **`12 / 12` test files, `54 / 54` tests** (`121.44s`), including:
  - `src/test/groupingEvaluation.test.ts` (**4/4** tests): Easy dataset (`Precision 1.00 / Recall 1.00`), Difficult dataset (`Precision 1.00 / Recall 1.00 / False Merge 0.00`), Ambiguous dataset (`100%` Unsorted), `"Chatgpt Bing"` + native mixed group split, hysteresis & reload preservation, and the 11-scenario semantic grouping/naming suite (`Context Development`, `LeetCode Practice`, generic-term isolation, rename/lock persistence).
  - 500-tab scale benchmark: `479ms` (`< 1500ms` budget).
- **Production Bundle & MV3 Archive (`npm run package`):** **PASS** — `context-extension-v1.0.0.zip` (`707,827` bytes, `35` entries, zero dev server leaks).
- **Real Google Chrome Stable MV3 E2E (`npm run test:e2e`):** **PASS** (**`11 / 11` steps**) — cross-window discovery, Save/Park, live addition of related tabs, group-preserving native Chrome Tab Group restoration, Recovery, Settings, Popup, Side Panel, and post-restart Undo Park.

---

## 6. Remaining Known Limitations & Trade-Offs of Optional AI

- **Opaque email bodies & generic titles:** Without page/email body scraping (intentionally excluded for privacy and zero `<all_urls>` host permissions), a notification email whose *subject line* omits any project/repo/ticket identifier cannot be linked deterministically to its repository.
- **Distinct apps on the same `localhost:<port>` with generic titles:** Sequential unrelated dev apps running on identical `localhost:5173` roots with generic `"Vite App"` titles cannot be differentiated without path/title tokens.
- **Trade-off of optional AI:** A local/remote LLM could infer looser synonym relationships (e.g., `"Redis Eviction Docs"` + `"Memcached TTL bug"` without shared keywords), at the cost of network/GPU latency, token setup, or privacy trade-offs. Context keeps deterministic multi-signal grouping as the fast, offline, predictable foundation, leaving AI strictly optional in **Draft with AI**, **Re-entry Brief**, and on-demand **Organize Unsorted (AI)**.
