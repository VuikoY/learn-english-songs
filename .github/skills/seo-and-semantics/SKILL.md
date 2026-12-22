---
name: seo-and-semantics
description: SEO, HTML semantics, internal linking, YouTube thumbnail performance, and SSR-safe randomization for LingoMix pages, modals, and below-the-fold sections.
---

# SEO, HTML Semantics & Media Rules

Apply these rules whenever creating, editing, or auditing pages, modals, or below-the-fold sections. For user-facing copy, also follow the project's Multilingual Feature UI skill and localize text through `lib/i18n/dictionary.ts`.

## 1. Heading hierarchy

- Use exactly one `<h1>` per page. Follow the responsive heading pattern in the multilingual feature UI skill.
- Never use `<h1>` inside modals, pop-ups, cards, or below-the-fold sections. Use `<h2>` for section headings and `<h3>` for card titles or FAQ questions.
- Keep heading levels in order: `<h1>` → `<h2>` → `<h3>`. Use Tailwind classes for visual size instead of changing semantic level.

## 2. Semantic HTML and internal links

- Wrap distinct content blocks in `<section>`, cards and media items in `<article>`, and navigation groups in `<nav>` where appropriate.
- Use Next.js `<Link href="...">` for internal routes such as catalogs, courses, word lists, and video pages. Do not use clickable `<div>` elements or buttons for navigation.
- Keep FAQ answers in the DOM with elements such as `<details>` and `<summary>` so the text is present for indexing.

## 3. YouTube thumbnails and performance

- Do not embed YouTube `<iframe>` players in catalogs, modals, grids, or SEO sections.
- Use direct static thumbnail URLs: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` through a regular `<img>` or Next.js `<Image>` when `i.ytimg.com` is configured in `next.config`.
- Add `loading="lazy"`, `object-cover`, and a meaningful `alt` based on the video title. Add an `onError` fallback that reveals a neutral gradient or placeholder.
- Keep the thumbnail's container sized independently so a failed image does not collapse the card layout.

## 4. SSR and hydration safety

- Do not call `Math.random()` during SSR or the initial render of a Client Component.
- For randomized media, choose the items in a Server Component and pass the result to the client, or choose them in `useEffect` after mount. A client-side choice must render a stable default slice or skeleton initially.
- When several sections show randomized media, use distinct items where possible so the collage, media cards, and adjacent cards do not repeat the same video.

## Quick audit

1. Is there exactly one `<h1>` on the page?
2. Do sections use `<h2>` and cards or FAQ questions use `<h3>`?
3. Do YouTube previews use `mqdefault.jpg`, lazy loading, a meaningful alt, and an error fallback, with no `<iframe>`?
4. Do internal routes use `<Link href="...">`?
5. Is random media selection safe for SSR and hydration?
