# Context — Existing Media Audit & Missing Footage Checklist

**Audit Date:** December 2026  
**Repository Checked:** `d:\Context`

---

## 1. Honest Inventory of What Actually Exists Today

A direct workspace scan confirmed:

1. **Video / Screen Recordings (`.mp4`, `.webm`, `.mov`, `.mkv`) in `d:\Context`:** **None (`0` files found).**
2. **Screenshots Committed Inside `d:\Context\public\screenshots\` (3 static PNGs):**
   - `v2-01-live-desk.png` — Shows Light Studio Live Desk (`Oauth Eng` group, 5 tabs, Group Inspector panel, `1 unsorted`). **Caution:** Uses E2E synthetic fixture URLs (`127.0.0.1/linear/eng-412`, `localhost/github/pr-88`, `"with a very long page subtitle for wrapping tests"`).
   - `v2-05-resume-preflight.png` — Shows Resume Preflight modal (`Ready to pick up where you left off?`, Re-entry Brief, `"Restore..."`, `"Folded 2 drifted tab(s)"` toast). **Caution:** Uses fixture URLs (`Fixture /linear/eng-412-followup`).
   - `v2-06-resume-verification.png` — Shows post-resume `Thread & Tab Group Verification Report` (`You're back in your workspace. 5 of 5 tabs created successfully`). **Caution:** Same synthetic fixture project (`Oauth Eng`).
3. **Icons Available for Brand End Card:**
   - `d:\Context\public\icons\icon-128.png` (clean transparent green mark).
4. **Session E2E / Snapshot Stills (Artifact Snapshots Folder):**
   - Static screenshots (`v2-01-live-desk.png` through `v2-10-sidepanel.png`, plus `01-landing-light.png` through `10-toolbar-popup.png`, `08-settings-orbit-dark.png`) — all helpful visual references, but **static images generated during test runs**, not continuous Chrome screen recordings of real work.

### Why This Matters Under Product Accuracy Rules
- We **cannot** publish synthetic E2E test URLs (`127.0.0.1`, `"Fixture /linear/..."`) as real-world browser proof without undermining technical credibility.
- We **cannot** fake **Park Task** (Scene 5), **Drift/Change Detection** (Scene 6), or **End-to-End Chrome Tab Group Restoration** (Scene 7) by animating fake cursors over static screenshots.

---

## 2. Exact Recording Setup Before Capturing Missing Shots

To capture clean, credible 1080p footage in Chrome (`1920x1080` or crisp `1600x900` window centered):

- **Extension Mode:** Load the built production `dist/` unpacked in Google Chrome Stable (`chrome://extensions`).
- **Recommended Theme for Launch Video:** Switch Context inside Settings/Sidebar to **Studio Dark** (matches the `#131513` dark canvas and `#58B388` mint green identity requested for the video; or keep **Studio Light** consistently across all 4 captures—do not mix themes abruptly mid-demo).
- **Hide Chrome Personal Clutter:** Use a dedicated clean Chrome profile (`Context Demo`) with bookmarks bar hidden (`Ctrl+Shift+B`), zero personal email tabs, and zoom at `100%–110%` so UI labels read clearly in feed videos.
- **Sample Real-World Browser Windows Setup (Instead of `127.0.0.1` Fixtures):**
  - **Chrome Window 1:**
    1. `https://github.com/kanu-priy/Context`
    2. `https://github.com/kanu-priy/Context/issues` (or an issue/PR page)
    3. `https://react.dev/reference/react` (or Chrome Extensions Tab Groups docs)
    4. `https://leetcode.com/problemset/` *(unrelated distraction tab -> proves Unsorted)*
  - **Chrome Window 2:**
    5. `https://developer.chrome.com/docs/extensions/reference/api/tabGroups`
    6. `https://www.figma.com/` (or Context architecture doc tab / localhost preview)
    7. `https://news.ycombinator.com/` *(unrelated distraction tab -> proves Unsorted)*

---

## 3. Exact 4 Missing Shots Needed (In Priority Order)

### Shot A — Scene 4: Live Desk Auto-Discovery & Cross-Window Context (`~12–15s` raw clip)
- **What must appear on screen:**
  1. Open **Context** full Workspace App (`Current Tabs / Live Desk`).
  2. Hover / pause 2 seconds on a real grouped cluster (e.g. **Context Development**) showing tabs from both **`Win 1`** and **`Win 2`** inside the same topic group.
  3. Click **Inspect** so the right-hand **Group Inspector** opens and displays **`WHY GROUPED`** + matching signals cleanly.
  4. Scroll slightly or pan cleanly so the separate **`UNSORTED`** row below is visibly untouched.
- **Success check:** Viewer can read group title, `Win 1`/`Win 2` cross-window badges, and `Why grouped` signals clearly with real websites (no `127.0.0.1`).

---

### Shot B — Scene 5: Genuine Park Task + Notes Flow (`~12–14s` raw clip)
- **What must appear on screen:**
  1. From the **Context Development** group, click **Save group ->** (or Save/Park modal).
  2. Show typing real concise notes into:
     - **Where I left off:** *"Audited cross-window tabSignals & grouping thresholds."*
     - **Next step:** *"Verify Tab Group restoration and run final checks."*
  3. Click **Save & Park** (or Save Workspace -> Park).
  4. Wait 2 seconds to show the group's tabs cleanly closing inside Chrome **while Chrome Window 2's unrelated tabs stay completely open**, AND show the **`Parked`** banner + **`Undo Park`** control inside **My Workspaces**.
- **Success check:** Both the action (notes saved + Park clicked) AND the real outcome (only task tabs parked, Workspace persisted, Undo Park visible) appear in one clean flow.

---

### Shot C — Scene 6: Drift / Evolution Awareness & Checkpoints (`~10–12s` raw clip)
- **What must appear on screen:**
  1. Open an unrelated Chrome tab OR a new tab related to the saved workspace (e.g., `github.com/kanu-priy/Context/pulls`) while the workspace is saved/parked.
  2. Open **My Workspaces** / Workspace Detail and show the **drift / new related tab badge** (`+1 new related` / `Add related tabs` or **Fold related tabs**) AND click **Checkpoints** tab showing checkpoint history / comparison of what was added or changed.
- **Success check:** Viewer visibly sees Context detect new work related to the saved workspace or compare a checkpoint diff—honestly matching narration (*"Context helps identify changes in your saved task"*).

---

### Shot D — Scene 7: End-to-End Resume Task Into Chrome Tab Groups (`~14–16s` raw clip)
- **What must appear on screen:**
  1. On the saved **Context Development** workspace, click **`Resume workspace`**.
  2. Pause ~2 seconds on the **Resume Preflight** dialog showing:
     - *Where I left off* + *Next step*
     - `Preserve saved grouping (Chrome Tab Groups · Default)`
  3. Click **`Resume task`**.
  4. **Crucial outcome beat:** Switch / keep screen view showing the **newly opened Chrome window** where the restored tabs appear cleanly inside a **named, color-coded Chrome Tab Group (`Context Development`)**, alongside the **`Thread & Tab Group Verification Report`** ("You're back in your workspace")—while the pre-existing Chrome window stays open untouched in the taskbar/background.
- **Success check:** Both the preflight prompt AND the actual Chrome window with its native colored Tab Group are captured cleanly—not just a button click.

---

## 4. Recommended Next Step After Reviewing This Plan

Choose one of two paths:
1. **Path 1 (Recommended — Full Genuine Launch Cut):** Record **Shots A–D** (~50 seconds of raw Chrome footage total, 5–10 minutes to capture cleanly with OBS or Windows Snipping Tool `Win+Alt+R` -> `.mp4`), place them in `d:\Context\video\raw\`, and I will assemble, voice, edit, and export `video/Context_Product_Launch_LinkedIn.mp4` via `invideo`.
2. **Path 2 (Preview Cut First With Explicit Pending Slates):** Approve proceeding immediately in `invideo` to build the **first preview cut** now using:
   - Fully animated Scene 1, Scene 2, Scene 3, and Scene 8 motion graphics + voiceover + SFX,
   - Existing `v2-01` / `v2-05` / `v2-06` UI views *(clearly tagged if fixture stills are temporary)*, and
   - Honest dark editorial placeholder slates (`Pending Real Capture: Park Task / Drift / Full Tab Group Restore`) for Scenes 5–7 until you drop in the real clips—zero workflows faked.
