---
name: learning-activity-persistence
description: Required for media, collection, Phrase Mix, and course Mix practice flows that record Today word counts.
---

# Learning activity persistence

Use this skill whenever adding or changing a training screen or its session save behavior.

## Required behavior

- Every counted session must have a stable UUID session ID.
- Count only words or hidden phrases that the learner actually completed correctly.
- Store completed-word progress separately from local streak/best counters.
- Use the existing `queueLearningActivitySave` helper for exit saves.
- Register `pagehide` and component cleanup; cleanup must call the same save-before-exit function.
- Prevent duplicate saves with a session-level `activitySavedRef`.
- Reset the session ID, word count, and duplicate-save guard when a new independent training session starts.
- For Course Mix, use source `phrase-mix`, and count completed words without changing the ordinary Phrase Mix session behavior.
- When leaving a page through navigation or remounting, save only when at least one word was completed.
- If the save API rejects the session, surface the repository-standard error handling and never claim that a save succeeded.
