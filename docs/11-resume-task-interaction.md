# 11 — Context — Resume Task Interaction Specification

**Feature:** Resume Task  
**Priority:** Core MVP  
**Platform:** Chrome Extension, Manifest V3  
**Alignment:** Reconciles cleanly with `04`–`10` (Cross-window Task Continuity, Safe Preflight, Durable `RestoreRun` Journal)

## 1. Product Objective & Non-Negotiable Principles

Resume Task allows users to return to previously interrupted browser work safely and predictably:
- Reopen all saved tabs associated with a task or restore only selected threads/tabs.
- See which tabs are already open across browser windows and avoid unwanted duplicate tabs.
- Restore into a clean browser window by default, recover from interrupted/partially failed runs, and continue using saved notes and next-step information.

**Non-Negotiable Principles:**
1. Never close unrelated browser tabs.
2. Never silently move existing tabs between windows.
3. Never replace the contents of an existing browser window without explicit permission.
4. Never silently skip a saved tab.
5. Never report a tab as successfully restored merely because a browser window was created (`created` vs `loading`/`complete` distinction).
6. Preserve the original checkpoint regardless of restoration success.
7. Make interrupted restoration recoverable via a persisted `RestoreRun` journal.
8. Keep the task's notes and history intact.

## 2. Entry Points & Multi-Stage Flow

- **Workspace Library:** Primary `Resume` action + secondary actions (`Open task details`, `View checkpoints`, `Archive`).
- **Task Detail Overview:** Prominent `Resume` button + checkpoint/thread summary + *"Where I left off"* + *"Next step"* + changes since checkpoint.
- **Thread Detail:** Per-thread `Resume thread` action scoped cleanly to that thread's tabs.
- **Command Palette (`Ctrl/Cmd+K`):** `Resume last task`, `Resume task`, and `Restore latest checkpoint`.

```text
Task Library / Detail / Thread / Command Palette -> Click Resume
  -> Stage 2: Restore Preflight (Inspect URLs, Checkpoints, Threads, New Related Tabs [off by default])
  -> Stage 3: Duplicate Policy (Option A: Open separate copies [Default] | Option B: Skip already-open | All-Already-Open guard)
  -> Stage 4: Restore Configuration (One new task window [Default] | Expandable Advanced Options)
  -> Stage 5-6: Journaled RestoreRun Execution & Live Progress Screen (Stop anytime without silent close)
  -> Stage 7: Complete / Partial Recovery (Retry failed + Copy URL) / Failed Screen
  -> Stage 10-11: Interrupted SW/Browser Run Recovery & Companion Side Panel
```

## 3. Acceptance Criteria (RT-01 through RT-20)

All 20 acceptance criteria (`RT-01`..`RT-20`) defined in the user specification govern implementation and test verification in `src/test/resumeTaskSpec.test.tsx`.
