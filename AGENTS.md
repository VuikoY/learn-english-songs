<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Required project skills

Before making any code change, read all relevant project skills below. Treat them as required instructions for every code change; do not skip them because a task appears small. For documentation-only changes, read the skills relevant to the documentation and review README impact.

- `.agents/skills/multilingual-feature-ui/SKILL.md` — required for UI, user-visible text, headings, interactions, or feature behavior. Localize every visible string for all supported interface languages using `lib/i18n/dictionary.ts`.
- `.agents/skills/reuse-existing-ui/SKILL.md` — required before changing UI or adding components/styles. Inspect and reuse existing components, patterns, and design-system tokens before introducing new ones.
- `.agents/skills/readme-impact-review/SKILL.md` — required when reviewing changes. Check whether the README needs an update and follow the skill's review workflow.
- `.agents/skills/keyboard-layout-feedback/SKILL.md` — required when changing or adding exercise answer inputs or keyboard handling.
- `.agents/skills/seo-and-semantics/SKILL.md` — required for page, heading, SEO, link, thumbnail, and SSR-safe media changes.
- `.agents/skills/youtube-player-interactivity/SKILL.md` — required for YouTube player and surrounding layout changes; keep the iframe visible, uncovered, and interactive.
- `.agents/skills/transcript-line-id-persistence/SKILL.md` — required whenever editing, splitting, merging, replacing, repairing, or migrating transcript lines; preserve collection references and stable line IDs.
- `.agents/skills/mistake-tracking/SKILL.md` — required for every training flow that can accept a wrong answer, on any page or mode.
- `.agents/skills/training-stats-persistence/SKILL.md` — required for every training page or answer mode; keep shared today's-words, streak, record, and learning-activity persistence working everywhere.
- `.agents/skills/skill-registry-maintenance/SKILL.md` — required whenever creating or renaming a project skill.

Read the relevant `SKILL.md` files before starting implementation, then follow their required behavior and completion checks.

## LingoMix UI, layout, and SEO

Follow `rules-ui-seo.mdc` for the full project UI, layout, and SEO standards. In particular:

- Each page has one concise `<h1>` naming its main section or entity. Put page context in a `<p>` immediately after the `<h1>`; do not use `<h2>` as a decorative subtitle.
- The `<h1>` tag on pages contains only the main heading. Any subtitle/description must be rendered in a separate `<p>` after `</h1>` and hidden on mobile using `hidden sm:block` unless otherwise specified.
- Localize all interface text and headings for every supported language (`en`, `uk`, `pl`, and others configured by the app) through `lib/i18n/dictionary.ts`.
- Reuse existing UI components and patterns before creating components or styles.
- Keep training screens vertically compact so the video, shared statistics bar, and answer input fit on the first screen where practical.
