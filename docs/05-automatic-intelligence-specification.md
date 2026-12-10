# 05 — Automatic Intelligence Specification (Discovery & Grouping)

**Status:** Implementation-Ready Technical Specification  
**Primary Subsystems:** Live Tab Discovery, Metadata Normalisation, Multi-Signal Incremental Grouping Engine, Correction Memory, Chrome Group Bridge

---

## A. Live Tab Discovery Specification

Context must discover and synchronize every accessible browser tab automatically—without manual tab addition, without polling timers that drain battery, and without losing consistency across Manifest V3 (MV3) service worker terminations.

### 1. Discovery Lifecycle Scenarios

| Scenario | Chrome API Trigger | Required Behaviour | Edge / Failure Handling |
| :--- | :--- | :--- | :--- |
| **1. Initial Browser Scan (Post-Consent & Startup)** | `chrome.runtime.onStartup` / onboarding grant / SW re-init | Call `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })` + `chrome.tabGroups.query({})`. Normalize all permitted tabs, apply PrivacyGuard (Incognito/Exclusions), write to `chrome.storage.session`, run initial grouping pass, emit `INVENTORY_READY`. | If `tabs` permission was revoked externally or onboarding not yet completed, emit `DISCOVERY_AWAITING_CONSENT` without throwing. |
| **2. Multiple Windows** | `chrome.windows.onCreated`, `onRemoved`, `onFocusChanged` | Maintain a `windowsMap` ordered by `focused` then window ID. Ignore `'popup'`, `'devtools'`, or `'app'` Chrome windows unless explicitly a normal browser window (`windowTypes: ['normal']`). | When `onFocusChanged(WINDOW_ID_NONE)` occurs (OS focus loss), keep last focused normal window ID cached rather than clearing window context. |
| **3. Tab Created** | `chrome.tabs.onCreated(tab)` | Capture `tab.id`, `windowId`, `index`, `pendingUrl || url`, `openerTabId`, `groupId`, `pinned`, `incognito`, `createdAt: Date.now()`. Insert into session inventory immediately; mark `dirtyForGrouping`. | Chrome often fires `onCreated` with `url: ""` and `pendingUrl: "chrome://newtab/"`. Display temporary `"New Tab / Loading..."` card cleanly until `onUpdated` arrives. |
| **4. Tab Updated / Navigated** | `chrome.tabs.onUpdated(tabId, changeInfo, tab)` | React selectively when `changeInfo` contains `url`, `title`, `favIconUrl`, `pinned`, `groupId`, or `status === 'complete'`. Ignore `audible`, `mutedInfo`, `discarded` unless needed for UI badge (never trigger regrouping on audio toggle!). Update `lastNavigatedAt` if `url` changed materially after normalization. | Single-Page Apps (`History.pushState`) emit `url` + `title` without `status: 'loading'`. Always re-normalize on `changeInfo.url` or `changeInfo.title`. |
| **5. Tab Moved / Cross-Window Drag / Prerender Swap** | `onMoved`, `onAttached`, `onDetached`, `onReplaced` | Update `windowId` and `index` immediately via fast path (`< 50ms`, no full regroup). On `onReplaced(addedTabId, removedTabId)` (Chrome prerender/instant swap), transfer `sessionTabKey`, opener lineage, and user correction binding from `removedTabId` to `addedTabId`. | Cross-window drag fires `onDetached` followed rapidly by `onAttached`. Update `windowId` cleanly on `onAttached`; handle missing tab gracefully via scoped window sync. |
| **6. Tab Activated** | `chrome.tabs.onActivated(activeInfo)` | Update `active` flag in that window and `lastAccessed = Date.now()`. Highlight active tab in Live Desk / Side Panel. **Do NOT trigger regrouping** on tab switch to guarantee zero UI jumping. | If `tabId` is absent from session cache (missed wake race), fetch single `chrome.tabs.get(tabId)` and reconcile. |
| **7. Tab Closed** | `chrome.tabs.onRemoved(tabId, removeInfo)` | Remove `tabId` from `LiveTabState[]` and its `GroupAssignment`. If `removeInfo.isWindowClosing`, batch-prune all tabs in `windowId`. **Never alter previously saved Workspaces, Threads, or Checkpoints.** If a user-locked group becomes empty (`0` live tabs), preserve the empty locked group shell for the current browser session until dismissed or browser restart. | Fast-path UI update (`50ms`), skipping noisy debounce if no remaining tabs need re-clustering; record tab in short-lived rolling recovery buffer if part of an unexpected window close. |
| **8. Native Chrome Tab Groups** | `chrome.tabGroups.onCreated/Updated/Removed/Moved` | Record native group `id`, `title`, `color`, `collapsed` in `nativeGroupsMap`. Use co-membership as a passive grouping hint only. Never mutate Chrome tab groups automatically. | Guard `chrome.tabGroups` calls behind permission availability check (`tabGroups` optional/declared). |
| **9. Restricted Browser Pages** | `url` starts with `chrome://`, `chrome-extension://`, `edge://`, `about:`, `devtools://`, `view-source:`, or `https://chromewebstore.google.com` | Retain visibility in Live Desk with `isRestricted: true`, subtle shield/lock badge, and category tag (`"Browser System"` / `"Extension Page"`). Keep excluded from topic-mixing with regular web tabs unless user explicitly places them together, and warn gently during save/restore since Chrome limits programmatic restoration of certain internal URLs. | Context's own `index.html` extension tab is tagged `isContextSurface: true` and hidden from cluttering topic clusters by default (toggleable in Settings: *"Show Context tab in Live Desk"*). |
| **10. Incognito Behaviour** | `tab.incognito === true` + `chrome.extension.isAllowedIncognitoAccess()` | Manifest uses `"incognito": "spanning"`. Default `userPrefs.incognitoOptIn === false`: **PrivacyGuard immediately drops every `tab.incognito === true` before memory cache, grouping, or storage.** If user explicitly enables *"Include Incognito Windows"* in Settings AND toggled Chrome's *"Allow in incognito"*, Context marks them with an explicit Incognito badge, keeps them in `chrome.storage.session` ONLY (RAM-backed, cleared on restart), and never persists them into rolling crash recovery unless user explicitly clicks Save. | If `incognitoOptIn` is toggled from `true` -> `false`, purge all `incognito === true` live entries from `chrome.storage.session` immediately. |
| **11. Service Worker Termination & Recovery** | Top-level SW boot + `chrome.alarms` / event wakeup | All Chrome listeners registered synchronously on line 1 of `background.ts`. On wake, load `LiveTabState` + `GroupAssignment` from `chrome.storage.session` (`~5ms`), then run `reconcileWithBrowser()` diffing cached `chromeTabId`s against live `chrome.windows.getAll()` to drop stale IDs and ingest any tabs created during browser startup. | Prevents stale `chromeTabId` errors (`No tab with id`) and eliminates cold-start UI flicker. |

---

## B. Intelligent Grouping Engine Specification

Context's grouping engine solves the exact failure of domain-only extensions (which lump an educational CS lecture on YouTube with a cooking video, or a tax spreadsheet with an engineering RFC on Google Docs). It runs **100% locally** in deterministic TypeScript with explainable evidence.

### 1. Seven-Signal Multi-Dimensional Model

Each non-excluded `LiveTabState` extracts a normalized feature vector `TabFeatures`:
- `canonicalKey`, `registrableDomain` (eTLD+1), `subdomain`, `pathSegments[]`
- `entitySignature` (extracted structured identity, e.g., `github:owner/repo`, `github_pr:owner/repo#12`, `gdoc:<docId>`, `figma:<fileKey>`, `jira:<PROJ-123>`, `linear:<ENG-45>`, `localhost:<port>`, `search_query:<normalized terms>`)
- `titleTokens[]` (lowercased, stopword-removed, site-suffix stripped like `" - Google Search"`, `" | Notion"`, `" · GitHub"`, plus bigram phrases)
- `openerRootId` (resolved ancestor via `openerTabId` chain up to depth 5)
- `openedAt` / `lastNavigatedAt`, `windowId`, `nativeGroupId`

Pairwise affinity $S(a, b) \in [0, 1]$ between two tabs $a$ and $b$ is computed via weighted, capped evidence:

| Signal | Rule / Extraction | Max Contribution | Example Evidence Label |
| :--- | :--- | :---: | :--- |
| **1. Exact Entity Match** | Same `entitySignature` (e.g., same GitHub `owner/repo`, same Jira project key `PROJ-*`, same Figma team/file, same Google Docs/Sheet folder or localhost port) | `+0.55` | `"Same repository: acme/api"` or `"Same localhost:3000 app"` |
| **2. Opener / Search-Spawn Lineage** | `a.chromeTabId === b.openerTabId` OR shared `openerRootId` within same research session (excluding generic new-tab root) | `+0.38` | `"Opened from the same research thread"` |
| **3. Semantic Title & Path Overlap** | Weighted Jaccard + IDF-lite boost on rare shared `titleTokens` / `pathSegments` / extracted keywords | `+0.45` | `"Shared topic: oauth, pkce, callback"` |
| **4. Native Chrome Group Co-Membership** | `a.nativeGroupId !== -1 && a.nativeGroupId === b.nativeGroupId` | `+0.35` | `"Grouped together in Chrome"` |
| **5. Temporal Session Burst (Same Window)** | `a.windowId === b.windowId` AND `\|a.openedAt - b.openedAt\| <= 180s` (decaying linearly to `0` at `600s`) | `+0.18` | `"Opened together in Window 1"` |
| **6. Registrable Domain Affinity (CAPPED)** | Same `registrableDomain` — capped strictly at `0.22` alone! Never enough on its own (`< 0.58`) unless `domain` is strongly single-project (`docs.rs`, `localhost`, internal company wiki) AND corroborated by path/title/temporal signal | `+0.22` (cap) | `"Same workspace domain: linear.app"` |
| **7. Workspace / Correction Memory Affinity** | Both tabs match keywords/domains previously assigned together by user or match an existing saved `Workspace` / `Thread` signature | `+0.30` | `"Matches your 'Auth Migration' workspace"` |

> **Why Domain Capping Matters:** Two tabs on `youtube.com` (`+0.22`) opened 40 minutes apart with zero title/opener overlap score `0.22 < 0.58` -> they stay cleanly separated or in **Unsorted**. Two YouTube tabs both about `"React compiler"` opened within 2 minutes score `0.22 (domain) + 0.32 (title tokens: react, compiler) + 0.14 (temporal) = 0.68 >= 0.58` -> they cluster as **"React Compiler Research"**.

### 2. Clustering Algorithm & Confidence Calibration

1. **Pre-Pass — User Locks & Explicit Bindings:**
   - Apply `exclude_domain` / `exclude_pattern` -> route to excluded/Unsorted hidden or muted tray.
   - Populate every **User-Locked Group** and **Pinned Tab Override** first. Locked groups retain their exact membership (plus optional newly matching tabs ONLY if the user enabled *"Allow new matching tabs into locked groups"*, default `false` — strict lock freezes membership!).
2. **Candidate Pair Generation (Sub-Quadratic Indexed Lookup):**
   - For $N$ remaining unlocked tabs (supporting up to $500+$ tabs cleanly), build inverted indexes on: `entitySignature`, `openerRootId`, `titleTokens`, `registrableDomain`, and `nativeGroupId`.
   - Score only pairs sharing at least one indexed bucket (`O(N * avg_bucket_fanout)` instead of dense `O(N^2)`).
3. **Agglomerative Cluster Formation (Bounded Diameter):**
   - Construct undirected weighted edges where edge weight $S(a,b) \ge 0.48$.
   - Form connected clusters greedily in descending edge weight using average-linkage verification: a tab $t$ joins cluster $C$ only if $\text{meanAffinity}(t, C) \ge 0.52$ and cluster size stays cohesive (no transitive "chaining" bridging unrelated topics).
4. **Confidence Score & Thresholding:**
   - Each cluster computes `confidence` (`0.0–1.0`) from mean intra-cluster pairwise score + diversity of confirming signals (multi-signal clusters score higher than single-signal clusters).
   - **Auto-Group Threshold:** `confidence >= 0.58` AND `memberCount >= 2` (exception: `memberCount === 1` only if manually created/locked by user or strongly matches a pinned Workspace rule).
   - **Singletons & Weak Clusters (`< 0.58`):** Placed in the **Unsorted** group (`isUnsorted: true`). Every tab in Chrome is guaranteed to appear either in a named `AutoGroup` or in `Unsorted` — **zero orphaned or dropped tabs**.

### 3. Group Naming & Human-Readable Explanations

- **Naming Priority Order:**
  1. User-renamed override (`UserGroupingCorrection.overrideLabel`).
  2. Native Chrome group title if present & non-empty.
  3. Dominant `entitySignature` human name (e.g., `acme/context-app`, `PROJ-120 Auth Flow`).
  4. Top 2 highest-weight shared `titleTokens` formatted in Title Case + contextual suffix if helpful (e.g., `"OAuth & PKCE Docs"`, `"Flight Booking — Tokyo"`, `"Localhost:5173 Build"`).
  5. Fallback dominant domain clean name (`"GitHub Research"` — only when path/title tokens corroborate).
- **Explanation Generation:** Record the top 1–3 firing signal descriptors ordered by contribution weight into `explanationReasons[]` (e.g., `["Opened from the same search", "Shared terms: vite, crxjs", "Same window session"]`).

---

## C. Grouping Behaviour & Stability Rules

```mermaid
stateDiagram-v2
    [*] --> Idle: "SW Awake & Inventory Loaded"
    Idle --> Debouncing: "Tab Event (onCreated / onUpdated / onMoved)"
    Debouncing --> Debouncing: "More events arrive (reset 350ms timer)"
    Debouncing --> IncrementalClassify: "350ms quiet OR 1200ms maxWait reached"
    IncrementalClassify --> FastPathPreserve: "Tab activated / minor favicon update"
    IncrementalClassify --> LockAndCorrectionPass: "Evaluate User Corrections & Locked Groups"
    LockAndCorrectionPass --> MultiSignalCluster: "Build Inverted Index & Score Pairs"
    MultiSignalCluster --> HysteresisStabilizer: "Check group ID continuity & 0.18 delta guard"
    HysteresisStabilizer --> PersistSession: "Write GroupAssignments to chrome.storage.session"
    PersistSession --> BroadcastUI: "Push diff over Port to Popup/SidePanel/App"
    BroadcastUI --> Idle
    FastPathPreserve --> PersistSession
```

1. **Incremental & Debounced Pipeline:**
   - **Fast Path (`50ms` coalesced):** `onActivated`, `onMoved`, `onRemoved`, `favIconUrl`-only updates update tab coordinates/state in `chrome.storage.session` without running similarity clustering.
   - **Grouping Path (`350ms` quiet debounce, `1200ms` maxWait):** `onCreated`, `onUpdated` (URL or title change), `onAttached`, `onDetached`, `chrome.tabGroups` changes schedule incremental regrouping.
2. **Hysteresis & Anti-Flicker Guarantee:**
   - Previous group IDs are matched to new clusters by highest Jaccard tab overlap (`>= 50%` overlap keeps the existing `groupId` and card identity so Motion `layoutId` doesn't flash!).
   - **Switching Cost (`0.18` hysteresis margin):** If tab $t$ is already assigned to non-Unsorted cluster $C_{old}$ with score $s_{old}$, a competing cluster $C_{new}$ may pull $t$ only if $s_{new} \ge s_{old} + 0.18$ OR if $t$'s `canonicalKey` changed (user navigated to an unrelated site).
   - **Typing/Loading Protection:** While `tab.status === 'loading'` and title is still equal to URL, defer pulling that tab out of its current group until `status === 'complete'` or `1200ms` elapses.

---

## D. User Controls & Precedence Rules

Every user action in Live Desk or Side Panel writes an explicit intent handled synchronously before the next grouping broadcast:

| User Control | Behaviour & Persistence | Precedence / Interaction with Engine |
| :--- | :--- | :--- |
| **1. Rename Group** | Sets `overrideLabel` mapped to group's persistent signature / `groupId`. | Survives new tabs joining the group and browser restarts (when matched by >=50% tabs or explicit lock). |
| **2. Lock / Unlock Group** | Freezes group membership and title (`isLocked: true`). Shows lock icon. | Highest auto-group precedence: engine never removes or splits locked tabs unless tab is closed or user unlocks/moves it. |
| **3. Move Tab Between Groups** | Drag-and-drop or menu action (*Move to Group X* / *Move to Unsorted* / *Create New Group*). | Records a `pin_tab` correction for this `sessionTabKey` + `canonicalKey` so subsequent minor title updates do not bounce the tab back. |
| **4. Merge Groups** | Combines 2+ selected groups into one named group and records pairwise domain/entity affinity boost. | Merged group retains custom name and prevents auto-split during the session. |
| **5. Split Group** | Separates selected tabs out into a new group (or sends remainder to Unsorted). | Records negative affinity boundary for those tabs in current session so engine doesn't immediately re-merge them. |
| **6. Flexible Save** | Save **1 Group**, **Multiple Selected Groups**, **All Auto Groups (as Threads in 1 Workspace)**, or **Selected Tabs** into a new or existing Workspace. | Promotes ephemeral `LiveTabState[]` -> persistent `SavedTabSnapshot[]` + `Thread[]` + `Workspace` + initial `Checkpoint`. Zero browser tab alteration. |
| **7. Exclude Domain / Pattern** | Exclude e.g. `mail.google.com` or `meet.google.com`. | Excluded tabs either hide from topic clusters into a muted *"Excluded (N)"* section or are omitted from grouping (never included in *"Save All Groups"*). |
| **8. Pause Discovery** | Toggle `discoveryPaused = true`. Stops attaching new tabs / updating live inventory; shows clear banner *"Discovery Paused — Live tabs aren't updating"*. Saved Workspaces remain 100% accessible. | Immediately pauses event processing cleanly without tearing down listeners; resuming runs `reconcileWithBrowser()`. |
| **9. Apply to Chrome Tab Groups** | **Strictly explicit user button** on a Context Group (or multi-select) -> *"Group in Chrome"*. Shows preview of tabs & color; creates native Chrome group via `chrome.tabs.group()` + `chrome.tabGroups.update()`. | Never runs automatically; scoped ONLY to the chosen group's open tabs in their current window (cross-window tabs offer window choice or per-window native groups because Chrome Tab Groups belong to a single window). |
| **10. Reset / Re-cluster Unlocked** | Manual button *"Re-cluster Unlocked Tabs"* recomputes non-locked groups cleanly with fresh heuristics. | Respects locked groups and excludes while clearing transient session pins. |

---

## E. Privacy & Performance Engineering

### 1. Privacy Boundaries
- **Zero Remote Calls:** Grouping, keyword extraction, and scoring run 100% in local JavaScript inside the extension origin.
- **Zero Content Inspection:** Never injects content scripts, never reads page DOM, cookies, form inputs, or `chrome.history`.
- **Metadata Hygiene:** Tracking tokens (`token=`, `code=`, `auth=`, `session=`, `password=` query params) are redacted/stripped during normalization before storing explanations or URLs in logs/session caches where possible (while preserving full valid URL needed to restore `SavedTabSnapshot` when user explicitly saves a Workspace).

### 2. Performance Targets & Complexity Bounds

| Tab Count | Target Incremental Update | Target Full Re-cluster | Max Memory Footprint (Live Cache) | Algorithm Guardrail |
| :---: | :---: | :---: | :---: | :--- |
| **50 tabs** | `< 10 ms` | `< 15 ms` | `< 150 KB` | Inverted token/entity buckets |
| **100 tabs** | `< 15 ms` | `< 30 ms` | `< 300 KB` | Inverted buckets + pre-tokenized strings |
| **250 tabs** | `< 25 ms` | `< 75 ms` | `< 750 KB` | Cap bucket fanout (`> 60 tabs` same token ignored as stopword) |
| **500 tabs** | `< 45 ms` | `< 150 ms` | `< 1.5 MB` (well below `10 MB` `storage.session` limit) | Hard `250 ms` time-slice watchdog; graceful fallback to preserve Unsorted |

---

## F. Reference Pipeline Pseudocode

```typescript
// Incremental Event Pipeline & Grouping Engine (SW Background Spec)

class DiscoveryAndGroupingCoordinator {
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private firstPendingEventAt: number | null = null;
  private dirtyTabKeys = new Set<string>();
  private readonly QUIET_DEBOUNCE_MS = 350;
  private readonly MAX_WAIT_MS = 1200;

  async onTabUpdated(tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) {
    if (await this.isPaused()) return;
    if (tab.incognito && !(await this.isIncognitoAllowedAndEnabled())) return;

    // 1. Update live record immediately in memory + fast UI projection for non-clustering fields
    const liveTab = normalizeChromeTabToLiveState(tab);
    await sessionStore.upsertLiveTab(liveTab);

    const needsGrouping = Boolean(changeInfo.url || changeInfo.title || changeInfo.groupId !== undefined);
    if (!needsGrouping) {
      broadcastDiff('TAB_METADATA_MINOR', liveTab);
      return;
    }

    // 2. Schedule debounced grouping with maxWait ceiling
    this.dirtyTabKeys.add(liveTab.sessionKey);
    const now = Date.now();
    if (this.firstPendingEventAt === null) this.firstPendingEventAt = now;

    if (now - this.firstPendingEventAt >= this.MAX_WAIT_MS) {
      await this.flushGroupingPipeline();
    } else {
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        void this.flushGroupingPipeline();
      }, this.QUIET_DEBOUNCE_MS);
    }
  }

  async flushGroupingPipeline(): Promise<void> {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    this.firstPendingEventAt = null;
    const dirtyKeys = new Set(this.dirtyTabKeys);
    this.dirtyTabKeys.clear();

    const startTime = performance.now();
    try {
      const liveTabs = await sessionStore.getAllLiveTabs();
      const prevGroups = await sessionStore.getGroups();
      const corrections = await localStore.getCorrections();
      const prefs = await localStore.getPreferences();

      const result = runMultiSignalGrouping({
        liveTabs,
        prevGroups,
        corrections,
        excludedDomains: prefs.excludedDomains,
        dirtyKeys,
        budgetMs: 250,
      });

      await sessionStore.setGroups(result.groups);
      broadcastDiff('GROUPS_UPDATED', { groups: result.groups, durationMs: performance.now() - startTime });
    } catch (err) {
      // Reliability Guarantee: never drop tabs if grouping fails
      const liveTabs = await sessionStore.getAllLiveTabs();
      const fallbackUnsorted = buildSafeUnsortedFallback(liveTabs);
      await sessionStore.setGroups([fallbackUnsorted]);
      broadcastDiff('GROUPS_FALLBACK', { groups: [fallbackUnsorted], error: String(err) });
    }
  }
}

function runMultiSignalGrouping(input: GroupingInput): { groups: GroupAssignment[] } {
  const { liveTabs, prevGroups, corrections, excludedDomains, budgetMs } = input;
  const deadline = performance.now() + budgetMs;

  // Step 1: Separate excluded domains & Context's own internal UI tabs if hidden
  const eligibleTabs: LiveTabState[] = [];
  const excludedTabs: LiveTabState[] = [];
  for (const tab of liveTabs) {
    if (matchesExclusion(tab, excludedDomains)) excludedTabs.push(tab);
    else eligibleTabs.push(tab);
  }

  // Step 2: Apply Locked Groups & Explicit User Tab Bindings first
  const assignedKeys = new Set<string>();
  const lockedGroups = applyLockedGroupsAndOverrides(eligibleTabs, prevGroups, corrections, assignedKeys);

  // Step 3: Index remaining unlocked tabs (sub-quadratic inverted lookup)
  const unlockedTabs = eligibleTabs.filter((t) => !assignedKeys.has(t.sessionKey));
  const candidatePairs = findIndexedCandidatePairs(unlockedTabs, deadline);

  // Step 4: Score multi-signal affinity & enforce Hysteresis (0.18 margin against prevGroups)
  const rawClusters = clusterWithConfidence({
    tabs: unlockedTabs,
    pairs: candidatePairs,
    prevGroups,
    corrections,
    minAutoConfidence: 0.58,
    hysteresisMargin: 0.18,
  });

  // Step 5: Name clusters, generate explanationReasons, route weak/singletons to Unsorted
  const autoGroups: GroupAssignment[] = [];
  const unsortedKeys: string[] = [];

  for (const cluster of rawClusters) {
    if (cluster.confidence >= 0.58 && cluster.tabKeys.length >= 2) {
      autoGroups.push({
        id: resolveStableGroupId(cluster.tabKeys, prevGroups),
        title: deriveReadableGroupTitle(cluster, corrections),
        isUnsorted: false,
        isLocked: false,
        confidence: cluster.confidence,
        explanationReasons: cluster.topReasons.slice(0, 3),
        liveTabKeys: cluster.tabKeys,
        computedAt: Date.now(),
      });
    } else {
      unsortedKeys.push(...cluster.tabKeys);
    }
  }

  const unsortedGroup: GroupAssignment = {
    id: 'grp_unsorted',
    title: 'Unsorted',
    isUnsorted: true,
    isLocked: false,
    confidence: 1,
    explanationReasons: ['Tabs with low topic confidence or singletons stay visible here'],
    liveTabKeys: unsortedKeys,
    computedAt: Date.now(),
  };

  return { groups: [...lockedGroups, ...autoGroups, unsortedGroup] };
}
```
