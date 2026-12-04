---
name: learning-activity-persistence
description: Required whenever a training flow can increase Today's Words Covered, across every page and mode.
---

# Learning activity persistence

Use this skill whenever adding or changing a training screen or its session save behavior.

## Required behavior

- Treat Today's Words Covered as cross-page, cross-mode progress: every correctly completed hidden word/phrase in media, collection, Phrase Mix, Course Mix, and every answer mode must be counted and persisted for signed-in users.
- Route correct-answer counts through the shared `DailyWordCounterContext`; update its UI count immediately for every correct word, but do not send a database request per word.
- For signed-in users, sync once after a phrase is fully completed with every hidden word answered correctly. Send that session's stable UUID, source, and cumulative completed-word count.
- Track the last successfully synced session count. On `visibilitychange` to hidden, `pagehide`, or component cleanup, send a final checkpoint only if the session contains newly completed words not yet synced; this must also preserve correct words from an unfinished phrase.
- Keep database writes idempotent: use the same session ID and cumulative count for retries, and let the database add only the increase beyond the previously saved count.
- Guest counts remain local-only; never claim that a guest's count was saved to the database.
- Every counted session must have a stable UUID session ID.
- Count only words or hidden phrases that the learner actually completed correctly.
- Store completed-word progress separately from local streak/best counters.
- Use the existing `queueLearningActivitySave` helper for exit saves.
- Register `pagehide` and component cleanup; cleanup must call the same save-before-exit function.
- Save when the document becomes hidden where the flow remains mounted, and allow another checkpoint after the user returns to the page.
- Prevent duplicate saves with a session-level `activitySavedRef`.
- Reset the session ID, word count, and duplicate-save guard when a new independent training session starts.
- For Course Mix, use source `phrase-mix`, and count completed words without changing the ordinary Phrase Mix session behavior.
- Do not sync a phrase at its completion if any hidden word was revealed/skipped; keep its correctly answered words for the next eligible sync or exit checkpoint.
- When leaving a page through navigation or remounting, save only when at least one unsynced word was completed.
- If a phrase or exit save fails, surface/log the repository-standard error and leave the count eligible for the exit checkpoint; never claim that a save succeeded.

## Coverage check

Before finishing, search every caller of `incrementWordsToday` and verify that all correct-answer paths update the UI without issuing per-word requests. Search phrase-completion and exit-save paths to confirm they sync cumulative, unsynced counts. Verify all modes share those paths and that the API/database update is monotonic, counting only newly completed words toward today's total.
