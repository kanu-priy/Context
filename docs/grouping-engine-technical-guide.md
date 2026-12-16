# Context — Grouping Engine Technical Guide

**Module Scope:** `src/browser/chromeClient.ts`, `src/browser/inventoryStore.ts`, `src/grouping/identifiers.ts`, `src/grouping/similarity.ts`, `src/background/index.ts`, `src/app/hooks/useContextApp.tsx`, `src/app/components/AutoGroupCard.tsx`, `src/app/pages/CurrentTabsPage.tsx`  
**Design Constraint:** 100% local, deterministic, conflict-aware multi-signal clustering with user-correction precedence and explainable confidence. Zero webpage content scraping, zero broad `<all_urls>` permissions, zero mandatory accounts, and zero remote AI required for core grouping.

---

## 1. Purpose of the Grouping Engine

Browser users rarely organize tabs cleanly by window or domain. A single task frequently spans multiple windows and domains (e.g., a GitHub repository, a pull request, local `localhost:5173`, API docs, and a Figma frame), while unrelated tabs frequently share generic portals (`github.com`, `docs.google.com`, `bing.com`, `youtube.com`, `chatgpt.com`).

Context's grouping engine discovers accessible open tabs across normal Chrome windows and organizes clear task clusters with transparent explanations—while isolating conflicting projects, avoiding transitive bridge chains, preserving user locks/edits, and leaving genuinely ambiguous tabs visible in **Unsorted**.

---

## 2. High-Level Architecture

```mermaid
flowchart TD
    Chrome["Chrome Tabs / Windows / TabGroups APIs"] --> Discovery["chromeClient.ts + inventoryStore.ts"]
    Background["MV3 Service Worker (background/index.ts)\n350ms quiet / 1200ms maxWait debounce"] --> Discovery
    Discovery --> Snapshot["LiveTab[] Snapshot\n(firstSeenAt, lastActivatedAt, duplicates, exclusions)"]
    Snapshot --> Hook["useContextApp.tsx\n(structural fingerprint skip on pure focus switch)"]
    Hook --> Corrections["1. Apply Locked Groups & Manual Assignments"]
    Hook --> FeatureCache["2. Extract Cached Multi-Signal Features\n(identifiers.ts LRU cache)"]
    FeatureCache --> Index["3. Inverted Index Candidate Pairs\n(Token, Entity, Domain Family, Path Scope, Workspace, Native Group, Opener)"]
    Index --> PairScore["4. Pairwise Affinity & Conflict Scoring\n(scoreTabPair)"]
    PairScore --> Cluster["5. Bounded Relationship Clustering\n(No naive transitive bridging)"]
    Cluster --> Hysteresis["6. Confidence Calibration + Hysteresis + Unsorted Match Hints"]
    Hysteresis --> UI["CurrentTabsPage + AutoGroupCard + Popup + SidePanel"]
```

---

## 3. End-to-End Execution & Update Sequence

```mermaid
sequenceDiagram
    participant Chrome as Chrome Browser APIs
    participant SW as background/index.ts
    participant Inv as LiveTabInventory
    participant Hook as useContextApp.tsx
    participant Eng as similarity.ts + identifiers.ts
    participant UI as Live Desk / Popup / SidePanel

    Chrome->>SW: tabs.onCreated / onUpdated / onRemoved / windows / tabGroups
    SW->>SW: scheduleInventoryReconcile (350ms quiet / 1200ms maxWait)
    SW->>Chrome: queryCurrentTabs (normal windows, optional tabGroups metadata)
    SW-->>Hook: Port broadcast INVENTORY_UPDATED + action badge count
    Chrome-->>Hook: Window focus / direct tab listener -> Inv.upsertChromeTab / removeTab
    Hook->>Hook: Compare liveStructureKey (skip recompute if only active focus changed)
    Hook->>Eng: classifyLiveTabs(liveTabs, workspaces, groupCorrections, prevGroupingRef)
    Eng-->>Hook: GroupingResult (groups, unsortedTabs, restrictedTabs, excludedTabs, suggestedMatches)
    Hook-->>UI: Render AutoGroupCards, explanations, Unsorted possible-match chips
```

---

## 4. Chrome APIs Involved

- `chrome.permissions.contains` / `request({ permissions: ['tabs'] })` — runtime check before reading tab titles/URLs.
- `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })` & `getLastFocused` — multi-window inventory sorted with the focused window first.
- `chrome.tabGroups.query({})` (plus `tabGroups.onCreated / onUpdated / onRemoved`) — reads existing Chrome native Tab Group IDs, titles, and colors without silently mutating native Chrome tabs.
- `chrome.tabs` events (`onCreated`, `onUpdated`, `onRemoved`, `onAttached`, `onDetached`, `onMoved`, `onActivated`, `onReplaced`) — drives debounced reconciliation and incremental updates inside `LiveTabInventory`.
- `chrome.storage.local` + local IndexedDB (`ContextVaultDB`) — persists `GroupCorrections`, `workspaces`, and checkpoints across Chrome restarts.
- `chrome.storage.session` & `chrome.alarms` — ephemeral SW restart inventory summary and 2-minute rolling crash-guard alarm.

*(Note: Chrome extension APIs do not supply content bodies or full page text; `chromeClient.ts` strictly inspects permitted metadata fields: `id`, `windowId`, `index`, `openerTabId`, `title`, `url`/`pendingUrl`, `favIconUrl`, `pinned`, `active`, `incognito`, and `groupId`.)*

---

## 5. Key Data Structures (`src/app/types/index.ts`, `src/grouping/identifiers.ts`)

- **`LiveTab`:** Live browser snapshot including `chromeTabId`, `openerTabId`, `windowId`, `windowIndex`, `title`, `url`, `domain`, `position`, `pinned`, `active`, `nativeGroupId`, `nativeGroupTitle`, `isDuplicate`, `isRestricted`, `isExcluded`, `firstSeenAt`, and `lastActivatedAt`.
- **`TabFeatures`:** Cached normalized properties per `(title, url, domain)`: `canonicalUrl`, `hostname`, `registrableDomain`, `isGenericPortal`, `isSearchEngine`, `isAuthPage`, `isIncompleteMeta`, `pathScope`, `tokens`, `identifiers` (`TabIdentifier[]`), and `workflows`.
- **`PairAffinity`:** Edge evaluation result containing `score`, `hasConflict`, `conflictReason`, matched signal lists (`sharedTokens`, `sharedIdentifiers`, `sharedScope`, `openerLinked`, `nativeGroupLinked`, `sharedWorkspaceLink`, `temporalSupported`, `adjacencySupported`), and `signalCategories`.
- **`AutoGroup`:** Output cluster with stable `id`, deterministic `signature`, display `name`, natural-language `reason`, human-readable `signals[]`, calibrated `confidence` (`'high' | 'medium'`), `cohesion` (`0..1`), `locked`, `userModified`, `isConfirmed`, `tabKeys`, `tabs`, and total `score`.
- **`GroupCorrections`:** Persisted rules containing `tabAssignments` (`canonicalUrl -> groupName | '__UNSORTED__'`), `renamedSignatures`, `lockedGroups`, `excludedTabUrls`, `dismissedSignatures`, and `dismissedTabSets`.

---

## 6. Feature Extraction & Normalisation (`src/grouping/identifiers.ts`)

Each active non-restricted tab passes through `extractTabFeatures(tab)` (backed by a bounded 2,000-entry LRU map `FEATURE_CACHE`):

1. **Canonical URL Normalisation (`normalizeUrlForComparison`):** Lowercases hostname, strips default `:80`/`:443` ports and trailing slashes, and removes known tracking query parameters (`utm_*`, `fbclid`, `gclid`, etc.) while keeping meaningful query arguments and fragments.
2. **Search Engine & Auth / Incomplete Metadata Classification:**
   - Search engines (`google.*/search`, `bing.com/search`, `duckduckgo.com`, `search.brave.com`) are tagged `isSearchEngine = true`, with query terms extracted separately from `?q=`.
   - Authentication pages (`accounts.google.com`, `login.microsoftonline.com`, `*.auth0.com`, `/login`, `/signin`, `/sso`, `/oauth/authorize`) are tagged `isAuthPage = true` and routed to **Unsorted** so sign-in pages never cross-link unrelated work.
   - Blank or still-loading placeholders (`about:blank`, empty/untitled/host-only title) are tagged `isIncompleteMeta = true`.
3. **Structured Project & Task Identifiers:**
   - **Tickets (`ticket`):** Regex `\b([A-Z]{2,8}-\d{1,6})\b` (e.g., `ENG-412`, `PAY-88`).
   - **Source Repos & Items (`github_repo`, `github_item`):** `github.com/<owner>/<repo>` (`conflictScope: 'repo'`) and `#pull/issue` numbers.
   - **Local Dev Servers (`localhost`):** Normalizes `localhost` and `127.0.0.1` by port (`local:5173`).
   - **Document / Design / AI Threads (`gdoc`, `figma`, `notion`, `ai_chat`):** Scoped by document/file/chat ID (`conflictScope: 'gdoc' | 'figma' | 'notion' | 'ai_chat'`).
   - **Documentation Sites (`doc_project`) & Preview URLs (`preview`):** Non-portal `/docs` hosts and `.vercel.app` / `.netlify.app` subdomains.
4. **Stop-Word & Generic Token Filtering:** Strips stop words plus generic Chrome/UI noise (`home`, `dashboard`, `settings`, `signin`, `overview`, `welcome`, `search`, `untitled`, `new`, `tab`) and skips generic path segments (`/document`, `/watch`, `/search`, `/login`).

---

## 7. Mathematical Similarity Model (`scoreTabPair` in `src/grouping/similarity.ts`)

### A. Conflict Gate (Checked First)
If two tabs exhibit conflicting project scopes without an overriding shared linker (`sharedTicket`, `openerLinked`, or `nativeGroupLinked`), `scoreTabPair` marks `hasConflict = true` and assigns **`score = -4.0`**:
- Different `github_repo` keys (`repo:acme/payments` vs `repo:facebook/react`).
- Distinct scoped `gdoc` / `figma` / `notion` / `ai_chat` IDs when sharing `< 2` meaningful tokens.
- Distinct `doc_project` keys (`doc:apollographql` vs `doc:prisma`) when sharing `< 2` meaningful tokens.
- Both tabs `isSearchEngine` sharing `< 2` query tokens.

### B. Exact Implemented Signal Weights
When non-conflicting (`hasConflict === false`):

| Signal Category | Condition | Weight |
| :--- | :--- | :--- |
| Ticket identifier | Same `ticket` (`ENG-412`) | `+5.2` |
| GitHub issue/PR | Same `owner/repo#num` | `+5.0` |
| Same Document/Design/AI Thread | Exact `gdoc` / `figma` / `notion` ID | `+4.8` |
| GitHub repository | Same `owner/repo` | `+4.0` |
| Native Chrome Tab Group | Same window & `nativeGroupId >= 0` | `+4.0` |
| Localhost port | Same port (`>=1` token / standalone) | `+3.5` / `+1.6` |
| Cross-domain Dev Link | `localhost`/`preview` + `repo`/`ticket`/`figma`/`doc` sharing `>=1` token | `+1.8` |
| Docs Project | Same `doc_project` | `+3.0` |
| Keyword tokens | `>=3` shared (`+4.6..+6.2`), `2` shared (`+3.5`), `1` shared (`+1.3`) | `+1.3` to `+6.2` |
| URL Path / Registrable Domain | Non-generic `pathScope` / non-portal `registrableDomain` | `+2.2` / `+1.7` |
| Opener Relationship | `openerTabId` link + semantic support | `+1.9` |
| Saved Workspace Affinity | Both tabs match same active `Workspace` | `+1.4` |
| Supporting Workflow | Specialized workflow + `>=1` token/entity | `+0.9` / `+0.6` |
| Temporal / Window Adjacency | `firstSeenAt` within 3m or `lastActivatedAt` within 2m / pos dist `<=2` (only when semantic support exists) | `+0.5` / `+0.4` |

- **Pair Formation Threshold:** `PAIR_THRESHOLD = 2.65`.

---

## 8. Worked Numerical Example (Tabs A, B, C, D)

Consider four tabs opened across Chrome windows:
- **Tab A:** `https://github.com/acme/payments` — `"acme/payments: Checkout & Billing"`
- **Tab B:** `https://github.com/acme/payments/issues/31` — `"OAuth token refresh fails #31 · acme/payments"` (opened from Tab A)
- **Tab C:** `https://payments-docs.acme.io/oauth/refresh` — `"Acme Payments Docs — OAuth Token Refresh"`
- **Tab D:** `https://github.com/facebook/react` — `"facebook/react: UI library"`

**Step-by-step Pair Scores (`scoreTabPair`):**
1. **Pair (A, B):**
   - `sharedRepo` (`repo:acme/payments`): **`+4.0`**
   - 2 shared tokens (`"acme"`, `"payments"`): **`+3.5`**
   - `sharedScope` (`github.com/acme/payments`): **`+2.2`**
   - `openerLinked` with semantic support: **`+1.9`**
   - **Total Score = `11.6`** ($\ge 2.65$) $\rightarrow$ **Strong Edge**.
2. **Pair (B, C):**
   - 5 shared tokens (`"oauth"`, `"token"`, `"refresh"`, `"acme"`, `"payments"`): `+4.6 + min(1.6, 2 \times 0.5) =` **`+5.6`**
   - Workflow support (`technical docs`): **`+0.6`**
   - **Total Score = `6.2`** ($\ge 2.65$) $\rightarrow$ **Strong Edge**.
3. **Pair (A, C):**
   - 2 shared tokens (`"acme"`, `"payments"`): **`+3.5`**
   - **Total Score = `3.5`** ($\ge 2.65$) $\rightarrow$ **Connected (`cohesion = 3/3 = 1.0`)**. Cluster `{A, B, C}` forms cleanly with `confidence = 'high'`.
4. **Pair (A, D) and Pair (B, D):**
   - Tab A/B carry `conflictScope: 'repo'` = `repo:acme/payments`; Tab D carries `repo:facebook/react`.
   - Zero shared ticket, opener, or native group $\rightarrow$ **Conflict Gate triggers (`score = -4.0`, `hasConflict = true`)**.
   - **Result:** Tab D is never merged and stays isolated (or in its own React group if another React tab exists).

---

## 9. Bounded Clustering, Confidence & Hysteresis

- **No Naive Transitive Chaining:** Edges are processed in descending score order. A candidate tab `x` can join cluster `C` (or two clusters merge) **only if**:
  1. Zero conflicts exist between `x` and **every** member of `C` (`hasClusterConflict` is `false`), and
  2. Either `x` shares a strong primary identifier (`sharedStrongIdentifier || nativeGroupLinked`), or `x` connects with score `>= 2.2` to at least half of `C` (`Math.ceil(members.length * 0.5)`), or `edgeScore >= 4.2`.
- **Calibrated Confidence Levels (Heuristic, Not Probabilities):**
  - **High confidence:** `(hasStrongIdentifier || hasNativeGroup || maxSignalCategories >= 2) && avgEdgeScore >= 3.3 && cohesion >= 0.5`.
  - **Medium (`Suggested`):** `avgEdgeScore >= 2.65 && cohesion >= 0.45` (never promoted to `high` merely by tab count).
  - **Low (`Unsorted`):** Below threshold or conflicted. Single Unsorted tabs with non-conflicting pair score `>= 1.9` toward a cluster emit an optional `UnsortedMatchSuggestion` (`+ <Group Name>` pill) for 1-click user review.
- **Hysteresis & Stability:**
  - `previousResult` preserves stable group `id`s when canonical URL Jaccard overlap `>= 0.5`.
  - An unlocked tab stays in its prior cluster unless a rival cluster beats its prior cluster average affinity by `HYSTERESIS_SWITCH_MARGIN = 1.2`.
  - If one member of a 2-tab cluster briefly reloads (`isIncompleteMeta === true`), `classifyLiveTabs` holds the tab in the prior cluster briefly rather than collapsing the cluster.

---

## 10. Real-World Weaknesses Fixed & Reproducible Evaluation Metrics

### Why the `"Chatgpt Bing"` Group Previously Over-Merged
In an earlier version captured from real Chrome usage, 10 unrelated tabs (`chatgpt.com` chats, `claude.ai`, `bing.com/search?q=spotify`, `bing.com/search?q=chatgpt+full+form`, Gmail, IBM Careers, OpenAI Codex) were merged into `"Chatgpt Bing"` because:
1. `SPECIALIZED_WORKFLOWS` awarded `+2.7` (> `2.6` threshold) unconditionally to any pair of AI assistant tabs.
2. `bing.com` was missing from `GENERIC_PORTAL_DOMAINS`, causing `bing.com/search` URLs to share path scope (`+2.2`) + host token `'bing'` (`+1.5`).
3. Raw Union-Find chained unrelated groups together through any single shared token bridge.

**Fix:** Scoped AI threads (`conflictScope: 'ai_chat'`), `bing.com`/SERP query isolation + conflict gate, workflow reduced to `+0.9` weak corroboration only, and bounded conflict-free clustering.

### Reproducible Synthetic Dataset Evaluation (`src/test/groupingEvaluation.test.ts`)

| Dataset | Before Precision / Recall | After Precision / Recall | Before False Merge Rate | After False Merge Rate |
| :--- | :--- | :--- | :--- | :--- |
| **Easy** (cross-window dev + travel + noise) | `1.00` / `1.00` | **`1.00` / `1.00`** | `0.00` | **`0.00`** |
| **Difficult** (multi-repo GitHub, Docs/Figma/SERP traps, bridge trap) | `0.20` / `0.625` | **`1.00` / `1.00`** | `0.179` (`17.9%`) | **`0.00` (`0%`)** |
| **Ambiguous** (generic Dashboards, login, blank tabs) | `0` groups / `100%` Unsorted | **`0` groups / `100%` Unsorted** | `0.00` | **`0.00`** |

**Remaining Limitations:**
- Two separate websites discussing a shared obscure proper noun *not* visible in title or URL slug (and opened without an `openerTabId` or workspace history) cannot be linked without page-body inspection, by intentional privacy design.
- Cross-task tabs sharing the exact same `localhost:<port>` root URL with generic page titles (e.g., `"React App"`) cannot be separated purely from metadata; Context keeps single weak port matches cautious until keyword/ticket overlap exists.

---

## 11. Developer Explanation (Q&A & Walkthrough)

> **"How does Context automatically group browser tabs?"**

### 30-Second Explanation
Context listens to standard Chrome tab and window events across your browser windows, extracts lightweight structural features locally from tab titles, URLs, project identifiers (like GitHub repos, Linear/Jira tickets, Figma/Docs IDs, localhost ports), and parent-opener links, and runs a conflict-aware bounded clustering pass. Strong multi-signal matches form high-confidence groups with plain-English explanations, weaker matches appear as reviewable suggestions, and ambiguous or conflicting tabs stay in Unsorted—all locally on your device without reading webpage content.

### 2-Minute Technical Explanation
1. **Discovery & Incremental Sync:** `chromeClient.ts` queries normal windows via `chrome.windows.getAll` plus optional `chrome.tabGroups.query`. In the running app and background service worker, Chrome tab/window events feed a dual-debounced pipeline (`350ms` quiet / `1200ms` maxWait) and `LiveTabInventory` keyed by `chromeTabId`, tracking `firstSeenAt` and `lastActivatedAt` while skipping full re-clustering when only active focus changes.
2. **Feature Extraction & Privacy Filtering:** `extractTabFeatures` in `src/grouping/identifiers.ts` normalizes URLs (stripping tracking query parameters), filters stop words and generic portal noise, tags login/auth and incomplete loading tabs, and extracts typed project identifiers (`repo:owner/name`, `ticket:ENG-412`, `local:5173`, `gdoc`, `figma`, `ai_chat`). Features are cached in a 2,000-entry LRU map.
3. **Bounded Clustering & Conflict Avoidance:** Instead of naive $O(N^2)$ or blind Union-Find bridging, `similarity.ts` builds candidate pairs via inverted indexes (`byToken`, `byEntity`, `byRegDomain`, `byScope`, `byWorkspace`, `byNativeGroup`, `openerTabId`), applies explicit conflict penalties across distinct repositories/documents/searches, and grows clusters only when new nodes satisfy cohesion checks against existing cluster members.
4. **Confidence, Hysteresis & User Priority:** Locked groups and manual assignments run first and are never rearranged by automatic refreshes. Remaining clusters get calibrated `'high'` or `'medium'` confidence based on cohesion and independent signal diversity, with assignment hysteresis (`1.2`-point switching margin and transient-reload hold) preventing group ID churn.

### Five Likely Technical Interview Questions & Answers

1. **Why didn't you just use Union-Find (connected components) on pairwise scores?**  
   *Answer:* Union-Find is susceptible to transitive bridge chaining: if Tab A matches B (`schema` + repo) and B matches C (`schema`), C gets pulled into A's repo cluster even when A and C conflict. Sorting positive edges descending and checking cohesion plus zero pairwise conflicts against existing cluster members eliminates bridge false merges.

2. **How do you keep 300–500 open tabs fast inside a browser UI / MV3 extension?**  
   *Answer:* Three mechanisms: (a) an inverted index (`byToken`, `byEntity`, `byScope`, etc.) skips pairs sharing zero features and caps ultra-generic buckets at 35 items; (b) `extractTabFeatures` caches parsed URLs/tokens in an LRU map (`FEATURE_CACHE`); and (c) `useContextApp` computes a `liveStructureKey` so tab-switching focus changes don't trigger re-clustering. On Vitest benchmarks, 500 tabs cluster in ~600ms.

3. **Why not call an LLM or embed webpage text to get higher recall?**  
   *Answer:* Core browser grouping must work instantaneously offline with zero latency, zero token cost, and zero host/page-reading permissions (`<all_urls>` or scripting). Deterministic identifier/title matching runs in milliseconds on permitted metadata alone, while optional AI features (`Re-entry Brief`, `Draft with AI`, optional Unsorted helper) stay strictly opt-in in Settings.

4. **How do you stop groups from flickering while a user navigates or opens tabs?**  
   *Answer:* We debounce Chrome events (`350ms` / `1200ms` in `background/index.ts`, `180ms` in `useContextApp.tsx`), retain stable group IDs across updates via canonical URL Jaccard overlap ($\ge 0.5$), enforce a `1.2`-point hysteresis margin before moving an already-grouped tab, and hold transiently reloading tabs (`Untitled`) with their prior cluster.

5. **How do user corrections interact with Chrome restarts?**  
   *Answer:* `GroupCorrections` (locked canonical URL sets, manual URL-to-group assignments, renamed signatures, dismissed signatures + member URL sets, excluded tabs) are persisted in `chrome.storage.local` + IndexedDB (`ContextVaultDB`) and evaluated *before* automatic clustering inside `classifyLiveTabs`.
