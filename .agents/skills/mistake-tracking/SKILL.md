---
name: mistake-tracking
description: Required for every training flow that accepts answers and can record user mistakes.
---

# Mistake tracking

Use this skill whenever adding or changing an exercise, answer mode, training route, or persistence logic that can produce a wrong answer.

## Required behavior

- Record mistakes only for signed-in, non-anonymous users. Gate UI calls with `useAuthState().userId` and use `recordMistakeAttempt` from `lib/game/mistakes.ts`; the helper and SQL RPC independently verify the authenticated account. Never write to `user_mistakes` directly or use a service-role client in browser code.
- A phrase becomes an active mistake only after two consecutive wrong inputs. Call the shared helper once at that threshold, not once per wrong input. Preserve the flow's existing reset behavior after correct answers and revealed words.
- Ordinary training answers must not increase or reset `correct_streak`. Only the dedicated mistakes review flow may call `recordMistakeAttempt` with `fromMistakesPage: true`.
- Identify a phrase using its canonical `video_id` and zero-based transcript `line_index`. For mixed-video or collection exercises, plumb the source video and source transcript index into the shared trainer; do not substitute a page-local position, display text, or title. If a future exercise has no canonical transcript identity, update the shared schema and helper to use a stable phrase key before enabling tracking.
- Use `getMistakeCounts` for aggregate counts. Keep database writes atomic through the RPC and preserve RLS ownership checks.
- Log save failures and show a localized error through `lib/i18n/dictionary.ts` in every supported language. Do not silently drop failures or show success when a save fails.
- Keep mistake tracking separate from Today's Words Covered and other learning-activity persistence.

## Before finishing

- Search all answer handlers and callers to verify every page and mode records at the two-error threshold for signed-in users only.
- Verify that guest and anonymous sessions never call or can execute mistake-recording RPCs.
- Confirm normal correct answers do not change mistake streaks, source identifiers are stable, and all failure messages are localized.
- Run the focused typecheck, lint, and build. Update `README.md` when observable behavior or setup changes.
