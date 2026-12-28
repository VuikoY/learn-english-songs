# Skill registry maintenance

Use this skill whenever creating, adding, renaming, moving, or removing a project skill.

## Required behavior

- Discover the current project skills under `.agents/skills/**/SKILL.md`.
- Add a Markdown link for every skill to `.github/copilot-instructions.md`.
- Keep links relative to `.github/copilot-instructions.md`; use `../.agents/skills/<skill-name>/SKILL.md`.
- Keep one entry per skill and give it a short description of when to use it.
- When a skill is renamed or moved, replace the old registry entry instead of retaining duplicate or broken links.
- When a skill is removed, remove its `.github/copilot-instructions.md` entry and any equivalent required-skill references.
- Update `.github/copilot-instructions.md` and the equivalent required-skill list in `AGENTS.md` together.
- The registry skill itself must remain included in both registries.
- Do not leave an unregistered `SKILL.md` under `.agents/skills`.

## Before finishing

- Compare the discovered `SKILL.md` files against all entries in `.github/copilot-instructions.md`.
- Verify every registry link resolves.
- Verify skill names and descriptions match the actual skill purpose.
- Review the diff for accidental duplicate, stale, or broken skill entries.
