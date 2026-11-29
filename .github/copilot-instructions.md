# Project instructions

These instructions mirror the canonical repository guidance in `AGENTS.md`. Read and follow `AGENTS.md` before making changes, including its Next.js documentation requirement and UI/SEO rules.

## Required project skills

Before making any code change, read all three project skills below. Treat them as required instructions for every code change; do not skip them because a task appears small. For documentation-only changes, read the skills relevant to the documentation and review README impact.

- `.agents/skills/multilingual-feature-ui/SKILL.md` — required for UI, user-visible text, headings, interactions, or feature behavior. Localize every visible string for all supported interface languages using `lib/i18n/dictionary.ts`.
- `.agents/skills/reuse-existing-ui/SKILL.md` — required before changing UI or adding components/styles. Inspect and reuse existing components, patterns, and design-system tokens before introducing new ones.
- `.agents/skills/readme-impact-review/SKILL.md` — required when reviewing changes. Check whether the README needs an update and follow the skill's review workflow.

Read the relevant `SKILL.md` files before starting implementation, then follow their required behavior and completion checks.

## LingoMix UI, layout, and SEO

Follow `rules-ui-seo.mdc` for the full project UI, layout, and SEO standards. In particular:

- Each page has one concise `<h1>` naming its main section or entity. Put page context in a `<p>` immediately after the `<h1>`; do not use `<h2>` as a decorative subtitle.
- Localize all interface text and headings for every supported language (`en`, `uk`, `pl`, and others configured by the app) through `lib/i18n/dictionary.ts`.
- Reuse existing UI components and patterns before creating components or styles.
- Keep training screens vertically compact so the video, shared statistics bar, and answer input fit on the first screen where practical.

## Checks before pushing

Before any push, run `npm run lint` and `npm run knip`. Do not push while either command reports errors; fix the reported issues, rerun both checks, and push only after both pass. If a check fails, report the relevant failures and do not claim it passed.

When the user asks to push, include all intended tracked and untracked project changes in the commit and push them; do not silently leave unrelated code changes behind. Always exclude secrets and local-only files such as `.env.local`.
