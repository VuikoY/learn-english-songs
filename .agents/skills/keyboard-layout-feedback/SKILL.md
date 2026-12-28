# Keyboard layout feedback

Use this skill whenever adding or changing answer inputs, keyboard shortcuts, or training exercise handlers.

## Required behavior

- Detect wrong keyboard layouts in every training page and every answer mode:
  - media training;
  - collection practice;
  - LingoMix;
  - Course Mix;
  - mistake review;
  - any future page or mode that accepts letter answers.
- Use `lib/game/keyboardLayout.ts` for script/layout detection. Do not add page-local layout-check implementations.
- Route mismatches through layout feedback only:
  - show the shared `KeyboardLayoutWarning`;
- do not trigger the wrong-answer, shake, reveal, streak-reset, or mistake-recording flows;
- do not count layout mismatch as a mistake or reveal a word.
- Apply detection to physical keyboard events, mobile/text-input `onChange` events, and fill-in-the-blanks letter shortcuts.
- Do not treat layout mismatch as a correct answer, reveal a word, or bypass mistake tracking.
- Keep the warning visible for about 2.5 seconds and fade it before hiding.
- Reuse `components/game/KeyboardLayoutWarning.tsx`; do not duplicate warning markup.
- Add or update all interface translations for the warning in `lib/i18n/dictionary.ts`.

## Before finishing

- Search every answer handler for `onKeyDown`, `onChange`, and `onBeforeInput`.
- Verify media, collections, LingoMix, Course Mix, and mistake review share the mismatch rule.
- Verify new pages extend the shared utility/component instead of introducing local layout logic.
- Run the focused typecheck, lint, and build.
