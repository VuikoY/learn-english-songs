# YouTube player interactivity

Use this skill whenever changing or adding an embedded YouTube player, its surrounding layout, or player-related controls.

## Required behavior

- Keep the YouTube iframe fully visible and directly interactive. Never mask, blur, dim, disable pointer events on, or otherwise cover the iframe with custom UI.
- Do not place click targets, loading states, prompts, error messages, captions, or other overlays over the iframe. Render necessary controls and status messages outside the iframe's aspect-ratio container.
- Preserve the iframe's native YouTube controls and click behavior. Do not disable player input to implement app-level playback shortcuts.
- If an interaction such as replay or pause is needed, provide an accessible control outside the iframe and localize its text with the existing interface dictionary.
- Check every parent layout around the player for absolutely positioned elements that overlap the iframe, not only children rendered by the player component.

## Before finishing

- Inspect all call sites and responsive layouts surrounding the changed player.
- Verify no custom element overlaps the iframe and that the iframe remains clickable in every affected mode.
- Run the relevant lint and type checks.
