# Learn English with Songs

Next.js app for learning English through song subtitles, on-demand word and line translations, AI explanations, vocabulary practice and learning progress. Line translations are cached in each transcript's `lines_json` and can be corrected from the media subtitle editor or a saved collection snippet; corrections replace the cached translation for that target language.

The home page includes a Daily Plan for signed-in learners. It stores a daily word goal and activity checklist in the user's settings; media, collection, and sprint completion are tracked for the current UTC day.

## Local setup

1. Use Node.js 20+ and run `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the Supabase project URL, public anon/publishable key, server-only service-role key, Gemini API key and YouTube Data API key. PostHog analytics are optional: set `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` to enable them and optionally override `NEXT_PUBLIC_POSTHOG_HOST` (defaults to `https://eu.i.posthog.com`). Explanations use the `gemini-3.8-flash` model. `MOCK_AI=true` enables demo explanations without Gemini. `SUPABASE_SERVICE_ROLE_KEY` and `YOUTUBE_DATA_API_KEY` are used only by server routes; never expose them through a `NEXT_PUBLIC_` variable or browser code. Restrict the YouTube key to the YouTube Data API. Song search uses one YouTube Data API search request per query (100 quota units); it checks subtitles for up to 20 relevant videos with the existing `youtube-transcript` library and returns up to five videos with available subtitles. Phrase snippet search uses `youtube-sr` plus `youtube-transcript`; it returns an unsaved preview and does not cache or store search results. Uncached transcripts are retrieved with `youtube-transcript`; transcripts are cached in Supabase only after an authenticated user confirms them.
3. Apply the ordered migrations in `supabase/migrations` to your Supabase project (for example, link the project with `npx supabase link` and run `npx supabase db push`). `supabase/schema.sql` is a legacy pointer; database changes are managed by migrations.
4. In Supabase Authentication, enable Google and Email/Password, and allow email signups if users should be able to register. The app has separate email/password sign-in and registration actions. With email confirmation enabled, users receive a confirmation link; otherwise Supabase can create a session immediately. Users who signed in with Google or a previous magic link can use “Встановити або відновити пароль” to set a password through Supabase password recovery. Add `http://localhost:3000/auth/callback` and your deployed `https://<domain>/auth/callback` to the allowed redirect URLs; set the site URL to the production origin.
5. Start with `npm run dev`.

The interface language is selected independently from the song/source language and the explanation/target language. The interface and explanation languages are Russian, Ukrainian, English, Polish and Spanish; songs can currently be studied in English or Polish. New visitors default to studying English. Their native and interface languages use the browser's supported non-English language when available, then the country reported by the hosting platform (for example, Poland selects Polish and Ukraine selects Ukrainian), and otherwise Ukrainian. Language choices are saved with the user's settings (or locally for a guest); a cookie mirrors the interface language so the server can render the selected language on the first response. Changing the languages being studied does not change the interface language.

Administrators can create flat or unit-based courses from existing collections in My Courses. Course fields include the learning language, publication status, and review-round count (1–4, default 3). Published courses appear in the `/courses` catalog and are filtered by the selected learning/source language; legacy `en:uk` language pairs are matched by their first language code. Catalog cards show the first lesson thumbnail and a compact horizontal progress bar, while `/courses/[slug]` pages show course and lesson progress, including the phrase and word totals and compact previews of each lesson's first media item. Lessons open in sequence across units: completed lessons remain available for replay, the next incomplete lesson is marked as current and can be started, and later lessons are locked. Unit-based courses open the unit containing the current lesson. Catalog cards and course pages calculate progress from completed collections plus completed Course Mix rounds, so reaching 100% requires every collection and every required round. Course Mix stays locked until every course collection is completed. Its rounds unlock after 1, 3, 7, and 14 days respectively, measured from the final collection completion for round 1 and from the previous round for later rounds; direct `/courses/[slug]/review` access redirects back to the course page whenever the collections are incomplete, all rounds are complete, or the next interval has not elapsed. The Course Mix shuffles all unique phrases from course collections without repeats and prioritizes phrases with lower previous accuracy or skips. It reports round accuracy and speed, resumes the current round, and marks a course complete only after every collection and all required review rounds are complete. Course authoring and publication are restricted to administrators. Administrator-only My Courses and Problem Videos links appear in the profile menu below Achievements, separated from Sign Out. The profile menu also links administrators to `/admin/problem-videos`, where YouTube error reports are sorted by count and can be restored (clearing the error count) or deleted; error counts include at most one report per signed-in user per video every 24 hours.
User roles are stored in Supabase Auth `app_metadata` and included in session JWTs. New and existing accounts default to `user`. To promote an account, run this in the Supabase SQL editor using its user ID:

```sql
update auth.users
set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{role}', '"admin"'::jsonb, true)
where id = '<user-uuid>';
```

The user must refresh their session to receive the updated role claim.

Click a subtitle word for a quick translation, or click any visible word in fill-in-the-blanks or first-letter training (including LingoMix) to translate it. On mobile, tap the phrase area in first-letter mode to open the system keyboard; each letter is checked as you type. The player and Listen/Translation controls stay visible above the keyboard, and tapping either control keeps the keyboard open. Use the globe icon or the Right Arrow key to reveal the current full-line translation in training, lyrics, and transcript editing; in snippet lists, hover the snippet first. Translations are requested from MyMemory on demand; word translations are cached in the current page, while line translations are saved in the catalog song's Supabase transcript JSON when the server-side Supabase service key is configured. Use AI Explain for deeper contextual and idiom explanations. Owners can open the same full transcript timing editor from the media dashboard, trainer, collection practice, and LingoMix. It supports previewing, translating, adding, removing, merging, and splitting lines. Other users remain in read-only mode, and the server verifies song ownership before saving.

On `/my-collections`, each collection's completion indicator can be toggled manually; clearing it also deletes that collection's saved difficulty and accuracy progress.

Song lyrics and timings come from YouTube subtitles. Search shows videos even when subtitle availability cannot be checked; videos with confirmed subtitles are marked accordingly.

Songs can be marked as having hardcoded subtitles in the song editor. Their video picture is blurred during media, collection, and LingoMix playback while the YouTube controls remain usable. The LingoMix settings can temporarily force videos to be hidden or shown across the app.

The header search finds catalog media by title or artist, matching transcript text, and public collections by title or phrase in the active learning language. Search results can be added to existing collections. On mobile, media catalog filters are tucked under the Filters button and favorites are in the profile menu. On `/my-collections`, search for a phrase to preview matching snippets from project subtitles and YouTube; edit the title, text, and timing, duplicate or remove snippets, then save the draft as a collection. Search results are not stored until the collection is saved. Collections are private by default; publishing and the Make Public controls for media and collections are restricted to administrators and require at least three phrases for collections. Public collections are ordered by favorites and can be favorited from the catalog. The favorites page and header count are filtered to the active learning language and include media and public collections. LingoMix uses catalog media normally; with Only Favorites enabled it also uses favorited media, favorited collections, and the user's own collections for that language. Collection practice offers text, fill-in-the-blanks, and first-letter modes; each game mode advances to the next saved phrase after it is completed, including phrases from other videos. Media and collection training panels show two attempt indicators beside the word progress, marking up to two mistakes in the current line. In fill-in-the-blanks word banks, after two incorrect attempts the correct word's button is disabled and crossed out.

LingoMix can start with up to five phrases from a configured public onboarding collection, then seamlessly returns to the regular random pool. For signed-in users, LingoMix records a phrase as an active mistake after two consecutive wrong inputs. The home page Goal today panel links to `/mistakes` and shows due and active mistake counts; the authorized review route reuses the LingoMix trainer, tracks three correct repeats per phrase, and clears resolved phrases from the queue. Videos blocked or removed after being added are reported to Supabase and excluded from the Media catalog, collection practice, LingoMix, and Course Mix. LingoMix, Course Mix, and collection practice automatically skip unavailable videos; auto-skip pauses after three consecutive unavailable videos and resumes after playback or a manual skip. A direct media page shows a localized unavailable-video message. Guests see one-time hints for the language switcher and word bank; first-time users also see a one-time word-translation hint, and training controls show `1` to replay and `2` to reveal the translation on desktop and mobile. After two phrases, responsive hints and a keyboard-layout warning may guide first-letter practice. LingoMix is divided into rounds of five phrases and shows round progress, completed words, and accuracy. Round 1 offers links to media, courses, and adding a YouTube video; guests are invited to sign in after Round 2, and Round 3 introduces profile achievements. The Settings button opens a modal that closes on outside click or Escape. It controls favorite media and collection sources, pauses every five phrases, and offers a mobile-only Compact view (off by default and saved in `localStorage`) that hides the page heading, description, media title/favorite bar, and full statistics bar while moving the Settings button to the bottom. In Compact view, the clickable words-today counter keeps the same label-and-flame display as the statistics bar and appears between Listen and Translation; when the mobile keyboard opens, the page scrolls to the top. The panel also includes a Focus mode preference, saved in `localStorage`, that places the video first with Listen and Translation rails, the words-today link, and Settings button beside it; the resource title row sits directly below the video, followed by a three-stat row; the answer area, sprint, and heading continue below for scrolling, with 350px above the heading and compact spacing before the sprint timer. It can start a 100-, 200-, 500-, or 1000-word Sprint; later rounds continue with a brief toast. Compact view hides the transcript editor icon on mobile. Sprint sessions start from a paused `00:00` waiting state, can begin with the `Start` button or on the first answer, show word progress and a live `MM:SS` stopwatch above the video, finish with a compact results card, and save the best completion time for signed-in profiles. Guest sprint medals are previewed locally and transferred after sign-in. The collection IDs are configured by source language in `lib/onboarding-config.ts`; onboarding collections are hidden from the public collection catalog, global search, and course builder. Per-language completed or skipped phrase IDs and completion status are stored in the browser's `localStorage`; no database schema or user account is required. In From Translation / Active Recall, training automatically uses the word-bank phrase builder and the bank contains only words from the current target phrase, with no extra distractors. Returning to listening mode restores the previously selected input mode.

Mistake tracking for signed-in users covers LingoMix, media pages, collection practice, and Course Mix after two consecutive wrong inputs. In fill-in-the-blanks and first-letter modes, ordinary letter keys use the same wrong-answer and visual-feedback handling as clicking a word; the first wrong letter fills one error indicator and shakes the phrase, while the second consecutive wrong letter records the mistake. The `/mistakes` review page uses the same trainer to replay due phrases, while `/my-mistakes` lists all active mistakes for the signed-in user with review progress, scheduled dates, filters, and links back to each media phrase. The profile menu includes My mistakes. A new mistake or streak reset becomes available after 1 day; the first correct review defers it 3 days, the second defers it 7 days, and the third resolves it. Two wrong attempts reset the streak.

The home page includes a localized recommended-course card with course statistics, review-round status, and a randomly selected public course link. On wide screens it sits beside LingoMix; on smaller screens it follows the trainer. Below these, the page includes localized guides to the media catalog, courses, and word lists, popular media links, and a short FAQ. The guide section stays below the trainer when Focus mode reorders the training controls.

The browser uses only the Supabase public anon/publishable key. Never put a `service_role` key in client code or a `NEXT_PUBLIC_` variable. RLS protects vocabulary/settings and keeps private collections and their items owner-only, while allowing public reads of collections explicitly shared by their owners; verified transcript rows and rows belonging to public songs are readable. Direct Data API writes to the transcript table are revoked; the server route validates the signed-in user and performs the confirmation with its server-only service-role key. Explanation-cache writes require a signed-in account. Learning statistics and the leaderboard are on a separate page linked below the dashboard in the signed-in user menu. The Words Covered display increments immediately for each correct word. Signed-in media, collection, LingoMix, and Course Mix sessions sync their cumulative count after each phrase is fully answered correctly; hiding or leaving a page saves any additional correct words, including those in an unfinished phrase. Guest daily counts are stored only in their browser's localStorage. Daily word history is retained and displayed as a chart for the last 7 days, 30 days, or all time, with inactive days shown as zero. The leaderboard shares aggregated progress, shows each signed-in user their own profile name, and keeps other learners under stable pseudonyms; it does not expose email addresses. It ranks by words covered, average accuracy, completed media, then Hard completions.

Signed-in users can open `/achievements` from the profile menu. The page has Monobank-style medal cards for 23 progressive and secret achievements, including seven sprint challenges, filters, exact progress counters, unlock dates, and a total unlocked-progress bar. Existing user progress is evaluated retroactively after the achievement migration; new badge unlocks during training show a clickable toast linking back to `/achievements`. Guests cannot open this page and are redirected to sign-in or registration.

Course progress is calculated from normalized unique course phrases: each collection pass and each completed or in-progress Course Mix round contributes an equal share of the phrase total. Course catalog and course pages show this overall course progress; during Course Mix, the training progress bar shows correctly answered words in the active review round. The active Course Mix round position and deck state are saved in the user's Supabase course progress so the session can resume on another device; localStorage remains a fast fallback.

## Deploy to Vercel

### One-time setup

1. Import this GitHub repository into Vercel and keep the detected Next.js build settings. Set the Production Branch to the branch you deploy from (usually `main`).
2. In Vercel Project Settings → Environment Variables, add the following for Production. Add them for Preview too if preview deployments need access to the real services:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; never use a `NEXT_PUBLIC_` prefix)
   - `GEMINI_API_KEY`
   - `YOUTUBE_DATA_API_KEY` (server-only; restrict it to the YouTube Data API)
   - `MOCK_AI=false`
   - `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` (optional; omit to disable analytics)
   - `NEXT_PUBLIC_POSTHOG_HOST` (optional; defaults to `https://eu.i.posthog.com`)
3. Apply the database migrations as described below. Migrations run against Supabase separately from the Vercel app deployment.
4. In Supabase Auth, configure Google OAuth and email delivery as needed. Set the Site URL to the production origin and add the production site's `/auth/callback` URL to the allowed redirect URLs. Add preview callback URLs only if you use preview deployments for authentication.
5. After changing Vercel environment variables, trigger a new deployment so the build picks them up.

### Deploying changes

Before pushing, run `npm run lint`, `npm run knip` and `npm run build` locally. Push or merge the change to the configured Production Branch; Vercel builds and deploys it automatically. Pushes to other branches create Preview deployments. Check the deployment's build logs and open its URL to verify the app. If a deployment fails, fix the reported issue and push again, or redeploy the commit from the Vercel dashboard.

Keep secrets in Vercel's environment-variable settings and out of Git; `.env.local` is for local development only. Deployment requires access to the project's Vercel and Supabase accounts.

### Applying database migrations

Install and authenticate the Supabase CLI, then link this repository to the intended Supabase project:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase migration list
```

Check that the project reference is correct and compare local and remote migration history before proceeding. Preview pending changes, then apply them:

```bash
npx supabase db push --dry-run
npx supabase db push
```

The CLI may ask for the database password. Do not put database passwords, access tokens, or other secrets in Git or share them in chat. Review every pending migration before applying it to production. In particular, `20261019120000_remove_song_artist.sql` drops the `artist` column from `public.songs`, which deletes any data stored in that column. Back up or migrate that data first if it needs to be kept.

After initial setup, GitHub Actions applies new migrations automatically when changes under `supabase/migrations` are pushed to `main`. In GitHub, create a `production` environment under **Settings → Environments**, then add an environment secret named `SUPABASE_DB_URL` containing the full Session pooler URI for the production database. Rotate any database password previously exposed, and URL-encode reserved characters in the replacement password. Keep the URI private.

The workflow only runs for migration-file changes (or when started manually from Actions); it does not run as part of the Vercel build. Vercel may deploy the same commit in parallel, so make schema changes backward-compatible with the currently deployed app. Review every migration before merging it to `main`, especially destructive changes. After a successful run, check the workflow and Supabase migration history.

## Commands

```bash
npm run dev
npm run lint
npm run knip
npm run build
npm run start
```
