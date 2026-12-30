---
name: training-stats-persistence
description: Required whenever adding or changing a training page or answer flow; keep all shared training counters working across every mode.
---

# Training stats persistence

Use this skill whenever adding or changing a training page, trainer, answer mode, or shared exercise component.

## Required behavior

- Reuse `TrainingStatsBar`, `TrainingStatsProvider`, `useTrainingStats`, `DailyWordCounterProvider`, and `useDailyWordCounter`; do not create page-local copies of today's words, current streak, daily best, or all-time best.
- Display today's words in the shared bar unless the existing compact layout deliberately hides it and exposes `TodayWordsLink` separately.
- Every correctly completed hidden word or phrase must:
  - call `incrementWordsToday()` for immediate UI progress;
  - call `recordCorrectAnswer()` for the current word streak and records;
  - participate in the existing cumulative learning-activity save flow.
- Treat Today's Words Covered as cross-page, cross-mode progress for every media, collection, Phrase Mix, Course Mix, mistake-review, and future answer mode.
- Route correct-answer counts through `DailyWordCounterContext`; update the UI immediately for every correctly completed hidden word, but never send a database request per word.
- For signed-in users, sync once after a phrase is fully completed with every hidden word answered correctly. Send the stable session UUID, source, and cumulative completed-word count.
- Track the last successfully synced session count. On `visibilitychange` to hidden, `pagehide`, or component cleanup, send a final checkpoint only if the session contains newly completed words not yet synced. Preserve correctly answered words from an unfinished phrase.
- Keep database writes idempotent: use the same session ID and cumulative count for retries, and let the database add only the increase beyond the previously saved count.
- Guest counts remain local-only. Never claim that a guest count was saved to the database.
- Every counted session must have a stable UUID session ID.
- Count only words or hidden phrases that the learner actually completed correctly.
- Store completed-word progress separately from local streak/best counters.
- Use `queueLearningActivitySave` for exit saves and register both `pagehide` and component cleanup. Cleanup must call the same save-before-exit function.
- Save when the document becomes hidden while the flow remains mounted, and allow another checkpoint after the user returns to the page.
- Prevent duplicate saves with a session-level `activitySavedRef`.
- Reset the session ID, word count, and duplicate-save guard when a new independent training session starts.
- For Course Mix, use source `phrase-mix` and count completed words without changing ordinary Phrase Mix session behavior.
- Do not sync a phrase at completion if any hidden word was revealed or skipped. Keep its correctly answered words for the next eligible sync or exit checkpoint.
- When leaving through navigation or remounting, save only when at least one unsynced word was completed.
- If a phrase or exit save fails, log the repository-standard error and leave the count eligible for the exit checkpoint. Never claim that the save succeeded.
- Reset the shared current streak through `resetCurrentStreak()` after a wrong answer in every training mode. Revealed or skipped words must not count as correct and must not increase streak or word counters.
- Do not count a layout mismatch, preview, hint, navigation, or reveal as an answer.
- Mistake-review exercises may update the shared training counters, but their spaced-repetition `correct_streak` must continue to use `recordMistakeAttempt` with `fromMistakesPage: true`.
- Initialize stable training session IDs and cumulative unsynced counts in the shared trainer for media, collection, Phrase Mix, Course Mix, and mistake review. Preserve phrase-completion and exit checkpoints.
- Guest behavior remains local-only for persisted counters; signed-in saves use the existing API and database helpers.
- Surface save failures through the existing localized trainer error states and logs; never show success after a failed save.

## Before finishing

- Search every answer handler and every trainer caller for `incrementWordsToday`, `recordCorrectAnswer`, `resetCurrentStreak`, and learning-activity sync.
- Search every caller of `incrementWordsToday` and verify that all correct-answer paths update the UI without issuing per-word requests.
- Search phrase-completion and exit-save paths and confirm that they sync cumulative, unsynced counts.
- Verify media, collection, Phrase Mix, Course Mix, and mistake review share the same counter behavior.
- Verify wrong, correct, revealed, skipped, and unfinished-phrase paths count only eligible completed words.
- Verify the shared bar is rendered or a documented existing compact variant is used.
- Verify the API/database update is monotonic and counts only newly completed words toward today's total.
- Run focused typecheck, lint, and build. Update `README.md` if the observable behavior or documented route behavior changes.
