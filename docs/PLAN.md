# Double Feature: Architecture & Development Plan

(Formerly "Haasewald Movies". The Android package id `com.haasewald.movies` and the repository name are unchanged on purpose, so updates keep installing over the existing app.)

A personal Android app for discovering movies and TV. It knows which streaming services you pay for, learns your taste from your feedback, and is honest when it doesn't know something.

---

## 1. Research findings: data sources

Research was done in December 2026. Some vendor pages could not be fetched from the build environment because of network restrictions. Where a fact could not be verified against the vendor's own page, it is marked **(verify)**. The app was designed so that none of those facts are load-bearing.

### TMDB (The Movie Database): primary metadata source ✅

- **Cost/terms:** Free for non-commercial use. You must credit TMDB and show the notice *"This product uses the TMDB API but is not endorsed or certified by TMDB."* TMDB counts affiliate links as commercial use, so the app contains none.
- **Data:** titles, original titles, movie/TV, release dates, genres, overview, runtime, TMDB rating and vote count, cast, crew (director, writers, TV creators), posters, backdrops, trailers (YouTube keys), spoken and original languages, origin countries, US certifications (`release_dates` / `content_ratings`), seasons and episodes, **keywords** (used as "themes"), recommendations and similar titles, `external_ids` (the IMDb id).
- **Discover endpoint:** server-side filtering by genre, year range, runtime, vote average/count, original language, cast, crew, keywords, **`with_watch_providers` + `watch_region` + `with_watch_monetization_types`**.
- **Limits:** no hard daily quota. TMDB asks for fair use, roughly 40–50 requests per second.
- **Credentials:** a free API key or "API Read Access Token" from themoviedb.org → Settings → API. The app accepts either.

### TMDB watch providers (data supplied by JustWatch): primary availability source ✅

- `/{movie|tv}/{id}/watch/providers` returns, per country, the lists **`flatrate`** (subscription), **`free`**, **`ads`**, **`rent`**, **`buy`**, each with `provider_id`, `provider_name` and `logo_path`.
- **This is what makes the Prime/AMC+ distinction possible.** JustWatch lists add-on channels as *separate providers*: "Amazon Prime Video" (included with Prime), "Amazon Video" (rent/buy storefront), "AMC+ Amazon Channel", "Paramount+ Amazon Channel", "Starz Apple TV Channel", "MGM+ Roku Premium Channel" and so on. A title that appears only under "AMC+ Amazon Channel" therefore does **not** show as included with your Prime subscription.
- **Attribution required:** the app must credit JustWatch as the source. It does, on every detail page and on the About screen.
- **Limitations (material):**
  1. **No deep links per provider.** TMDB only returns a link to its own "where to watch" page. The app opens provider search pages (for example Netflix search for the title) and labels them as "Search on Netflix", not as direct links.
  2. **No date-added-to-service.** A true "Recently added to your services" row is not possible. The app shows "New releases on your services" (titles released in the last 12 months that are on your services now) and labels it that way.
  3. Data is updated about daily by JustWatch, so it can be a day or two stale.
  4. Discover's monetization filter is applied per title, not per provider/monetization pair. The app therefore re-verifies each result against the full per-title provider data before calling it "Included".

### OMDb: IMDb ratings (optional) ✅

- IMDb has no free public API. OMDb returns `imdbRating`, `imdbVotes` and the Rotten Tomatoes/Metacritic scores, looked up by IMDb id.
- **Cost:** free key, **1,000 requests per day**. Patreon tiers start around $1/month for more. A free key is plenty because the app caches every lookup for 7 days.
- **Effect if absent:** IMDb ratings show as "IMDb: not configured" and the IMDb filter is disabled with an explanation. TMDB ratings are always shown and are labeled as TMDB. The two are never mixed.
- **Limitation:** TMDB discover cannot filter by IMDb rating. An "IMDb ≥ 7.0" filter is applied *after* fetching candidates, which costs one OMDb call per uncached title. The app limits this to about 40 lookups per search.

### Streaming Availability API (Movie of the Night, via RapidAPI): optional verification and deep links ⚠️

- Free tier: **100 requests per day** (confirmed by search results). Paid tiers are billed monthly through RapidAPI **(verify current prices)**.
- Offers `streamingOptions[country][]` entries with `type` = `subscription | free | addon | rent | buy`, an `addon` object for channels, and **direct deep links** (`link`) **(verify field names against current v4 docs)**. Lookup by TMDB id.
- **How the app uses it:** optional and off by default. If you add a RapidAPI key, the detail page fetches it on demand, caches the result for 24 hours, shows direct "Open in app" links, and marks availability as "Verified by 2 sources" when it agrees with JustWatch or "Sources disagree" when it doesn't. It is never used for bulk list filtering, because 100 requests a day is too few for that.

### Watchmode: evaluated, not chosen ❌

- Has a free developer tier (reported as roughly 1,000 credits per month **(verify)**), `sub/free/tve/rent/buy` source types, and deep links. The official OpenAPI spec notes that **TV deep links are paid-only**.
- Not chosen because its free quota is smaller than TMDB's effectively unlimited fair use, and its channel handling is no better than JustWatch's separate-provider model. It would add a third key without adding much. The availability layer is source-agnostic, so it could be added later.

### JustWatch direct API: not usable ❌

JustWatch's partner API is commercial and needs a contract. Its internal GraphQL endpoint is undocumented, and using it would mean scraping, which this project rules out. TMDB's licensed feed is the legitimate route to JustWatch data for personal projects.

### AI: Anthropic Claude API (optional) ✅

- Used only for the AI Assistant tab and the optional "AI profile analysis". Everything else works without it.
- **Default model:** Claude Opus 5.5 (`claude-opus-5-5`, $4 input / $20 output per million tokens). It can be switched in Settings to **Claude Haiku 5.5** (`claude-haiku-5-5`, $0.10 / $0.50), which is about 40× cheaper and good enough for turning a request into filters.
- **Expected cost:** an assistant request makes two calls: one to interpret the request (~1.5k tokens in, ~300 out) and one to pick and explain from the real candidate list (~4k in, ~800 out). That is about **$0.04 per request on Opus 5.5** and about **$0.001 on Haiku 5.5**. At 10 requests a day, that's roughly $12/month on Opus or $0.30/month on Haiku. Anthropic bills prepaid credits with no subscription.
- **What is sent to Anthropic:** your typed request; a compact summary of your preference profile (top liked and disliked features, plus up to 10 titles you rated highly); and the candidate list (titles, years, genres, ratings, availability labels). It does **not** send your notes, your full history, your API keys, or anything that identifies you.

### Summary of required and optional keys

| Key | Required? | Cost | Where to get it |
|---|---|---|---|
| TMDB API key or read token | **Required** | Free | themoviedb.org → Settings → API |
| OMDb API key | Optional (IMDb ratings) | Free (1,000/day) | omdbapi.com/apikey.aspx |
| Anthropic API key | Optional (AI assistant) | Pay-as-you-go | platform.claude.com |
| RapidAPI key (Streaming Availability) | Optional (verification and deep links) | Free (100/day) | rapidapi.com |

**Key storage:** keys are entered in the app (Settings → API Keys) and stored with `expo-secure-store`, which uses the Android Keystore with AES encryption. They are never in the repository, never in backups, and never in the APK. The trade-off: anyone with root access to an unlocked phone could extract them, and each key is sent directly to its own vendor over HTTPS. For personal keys with spending caps, this is reasonable. Set a monthly spend limit on your Anthropic key.

---

## 2. Architecture

```
┌──────────────────────── Android APK (Expo / React Native, TypeScript) ────────────────────────┐
│  UI (expo-router)   Home · Search · Assistant · Watchlist · Library · Settings · Title detail   │
│        │                                                                                        │
│  Domain (pure TS, unit-tested)                                                                  │
│   availability/classify  ·  recommend/features · profile · score · explain  ·  search/criteria  │
│        │                                                                                        │
│  Services: tmdb · omdb · streamingAvailability · ai (Anthropic SDK) · backup                    │
│        │                    (all responses cached in SQLite with TTLs)                          │
│  Storage: expo-sqlite (user data + caches)   expo-secure-store (API keys)                       │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
          │ HTTPS direct to vendors. No server of our own.
          ▼
   api.themoviedb.org · omdbapi.com · streaming-availability.p.rapidapi.com · api.anthropic.com
```

**Technology choices**

- **Expo SDK 58 + React Native 0.88 + TypeScript**, as you preferred. Every needed capability (SQLite, secure storage, file export and import, image caching, deep links) is a first-party Expo module.
- **expo-router** with JS bottom tabs. Material's native bottom navigation is capped at 5 items, and the app needs 6 sections.
- **expo-sqlite** stores all user data. It lives in the app's private storage, so it **survives APK updates** as long as every APK is signed with the same key (see §8).
- **No EAS cloud account needed.** GitHub Actions runs `expo prebuild` and then Gradle `assembleRelease`, signed with a keystore held in GitHub Secrets.
- **No backend.** Every call goes directly from the phone to the vendor.

---

## 3. Streaming availability model

Each (title, provider, monetization) entry is classified as one of:

| Class | Meaning | Rule |
|---|---|---|
| `included` | Included with a subscription you have | `flatrate` entry whose provider you marked as subscribed (a base service or a channel you added) |
| `free_ads` | Free with ads | `free` or `ads` entry (for example Tubi, Pluto, Prime Video with ads, Roku Channel) |
| `channel` | Needs an add-on channel you don't have | `flatrate` entry on a channel provider (name contains "Channel", or a known channel id) that you haven't subscribed to |
| `not_subscribed` | Subscription service you don't have | `flatrate` entry on a base service you haven't selected |
| `rent` / `buy` | Rental or purchase | `rent` / `buy` lists |
| `unknown` | No data for your region | the region has no provider entries |

- **Amazon:** "Amazon Prime Video" `flatrate` counts as included with Prime only if you selected Prime Video. "Amazon Prime Video with Ads" `flatrate` is treated the same way, because the ad tier is part of Prime. "Amazon Video" is the rent/buy storefront and never counts as included. Each "… Amazon Channel" provider counts only if you add that channel.
- **AMC+:** subscribing to "AMC+" (standalone) does **not** automatically include "AMC+ Amazon Channel" or "AMC+ Roku Premium Channel" titles. Settings lets you say "I get AMC+ through Amazon Channels" by subscribing to that specific channel provider. An optional **channel equivalence** setting treats channel listings of a service you already pay for standalone as included, because it is usually the same catalog. It is **off by default** (strict), and when it is on, the detail page says it was used.
- **Settings defaults:** show included = on; free with ads = off (optional); channels you don't have = off; rentals = off; purchases = off; region = US.
- **Verification label:** every availability block shows its source ("JustWatch via TMDB, checked 3 h ago"). If the Streaming Availability API is configured, it adds "Verified" or "Sources disagree".
- **Cache:** per-title availability is cached for 24 hours in SQLite and shown offline with its age.

---

## 4. Database schema (SQLite, versioned migrations via `PRAGMA user_version`)

```sql
settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)                    -- JSON values
subscriptions(provider_id INTEGER PRIMARY KEY, name TEXT, logo_path TEXT,
              is_channel INTEGER, added_at TEXT)
title_cache(media_type TEXT, tmdb_id INTEGER, data TEXT, fetched_at INTEGER,
            PRIMARY KEY(media_type, tmdb_id))                          -- normalized TitleDetail JSON
availability_cache(media_type, tmdb_id, region, source, data, fetched_at,
            PRIMARY KEY(media_type, tmdb_id, region, source))
omdb_cache(imdb_id TEXT PRIMARY KEY, data TEXT, fetched_at INTEGER)
http_cache(key TEXT PRIMARY KEY, data TEXT, fetched_at INTEGER)         -- list/discover responses
user_titles(media_type, tmdb_id, title, poster_path, year,
            rating INTEGER, thumb INTEGER, favorite INTEGER, watched INTEGER, watched_at TEXT,
            watchlist INTEGER, watchlist_added_at TEXT, not_interested INTEGER, skipped INTEGER,
            notes TEXT, feedback TEXT, tags TEXT, updated_at TEXT,
            PRIMARY KEY(media_type, tmdb_id))
history(id INTEGER PRIMARY KEY, media_type, tmdb_id, title, event TEXT, value TEXT, at TEXT)
feature_overrides(feature TEXT PRIMARY KEY, weight REAL, muted INTEGER, note TEXT)
saved_searches(id INTEGER PRIMARY KEY, name TEXT, criteria TEXT, created_at TEXT)
```

API keys are **not** stored here. They live in secure storage.

---

## 5. Recommendation methodology (transparent, local, inspectable)

### Features
Every title is turned into a sparse set of named features, all from real metadata:
`genre:Crime`, `kw:neo-western` (TMDB keywords = themes and story elements), `person:cast:Jeff Bridges` (top 6 billed), `person:director:Taylor Sheridan`, `person:writer:…`, `decade:2010s`, `lang:en`, `country:US`, `runtime:short|standard|long`, `type:movie|tv`.

**Aspect tags** come from your own feedback: `aspect:slow-pacing`, `aspect:great-acting`, `aspect:weak-ending`, `aspect:too-violent`, `aspect:too-romanticized`, `aspect:realistic`, `aspect:dark-tone`, `aspect:funny` and more. They describe *why* you felt something. Separately, a small dictionary maps some TMDB keywords to aspect hints. For example, the keyword "slow burn" maps to the hint `aspect:slow-pacing`, so dislikes about pacing can apply to unseen titles.

### Learning the profile (rebuilt from scratch every time, so no drift)
Each interaction has a signal value:

| Interaction | Signal |
|---|---|
| Rating 1–10 | (r − 5.5) / 4.5 → −1 … +1 |
| Thumbs up / down | +0.7 / −0.7 (ignored if a rating exists) |
| Favorite | +0.5 bonus |
| Watchlist | +0.25 |
| Not interested | −0.4 |
| Skipped | −0.1 |
| Watched, no other feedback | +0.1 |

**Reason-aware attribution** handles "I disliked it because it was slow". When negative feedback comes with aspect tags, most of the blame (70%) goes to those aspect features and only 30% is spread across the title's genres, people and keywords. "I liked the acting but hated the ending" adds +signal to `aspect:great-acting` and to the cast, and −signal to `aspect:weak-ending`. Genre is barely touched.

`learned[f] = Σ signal × attribution / √(number of rated titles containing f)`, which dampens features that show up everywhere. Features also need **at least 2 supporting titles** before they reach full strength.

You can see every learned feature in **Settings → Taste Profile**: its weight, the titles behind it, and controls to **override**, **boost**, **mute**, or **reset** it. Overrides are stored separately, so they survive rebuilding the profile.

### Scoring a candidate (0–100)
```
score = w_taste·taste + w_similar·similarity + w_quality·quality + w_runtime·runtimeFit
      + w_era·eraFit + w_avail·availability + w_pop·popularity − w_dislike·dislikeSimilarity
```
- **taste:** tanh-squashed sum of profile weights for the candidate's features
- **similarity:** max weighted Jaccard overlap with titles you rated ≥ 8 or favorited (this drives "Because you liked X")
- **dislikeSimilarity:** the same, against titles you rated ≤ 4 or thumbed down
- **quality:** IMDb rating if known, otherwise TMDB rating, shrunk toward 6.5 by vote count (Bayesian)
- **runtimeFit / eraFit:** distance from the runtime and decade ranges of titles you liked
- **availability:** included 1.0 · free_ads 0.8 · channel 0.3 · unknown 0.2 · rent/buy 0
- **popularity:** log-scaled. Default weight is 0.05, deliberately tiny.

Default weights: taste 0.30, similarity 0.25, quality 0.20, availability 0.10, runtime 0.05, era 0.05, popularity 0.05, dislike penalty 0.20. All are adjustable in **Settings → Recommendation Weights**. Watched and not-interested titles are excluded unless you ask for them.

### Explanations
These come from the top contributing terms, and nothing is invented. Example: *"You rated **Wind River** 9 and **Sicario** 8. This shares genre Crime, the keywords 'border', 'fbi', and director Denis Villeneuve. You tend to like 2010s films. Included with Netflix."*

Each claim maps to a non-zero term in the score breakdown, which you can expand on the detail page.

---

## 6. AI assistant design (grounded; it cannot invent titles)

1. **Interpret:** Claude receives your message and a compact profile summary and returns **structured JSON** (schema-validated with Zod) describing search criteria: media type, genres (by TMDB id), keyword phrases, year range, runtime, minimum ratings, people, "similar to" titles, exclusions such as "no comedy", count, and whether to include already-watched titles.
2. **Resolve and search locally:** the app resolves keyword phrases to TMDB keyword ids, people to TMDB person ids, and "similar to X" to TMDB recommendations of X. It runs TMDB discover with your subscription filter, verifies availability per title, applies the IMDb filter through OMDb, and scores everything with the local engine.
3. **Select and explain:** Claude gets the top ~25 *real* candidates (with metadata and your profile) and returns structured JSON: an ordered pick list **by candidate id** plus a one-sentence reason each. The app **drops any id that wasn't in the candidate list**, so a hallucinated title cannot appear. Availability and ratings shown come from the app's data, not from Claude.
4. **Without AI:** if no key is set or the call fails, a built-in rule-based parser handles common phrasings ("gritty crime after 2015 under 2 hours, no comedy, IMDb 7+") and the results are shown with the local explanations.

---

## 7. Screens

1. **Home:** hero backdrop for the top pick. Rows: Recommended for You · Because You Liked X · Top Rated on Your Services · New Releases on Your Services · Hidden Gems · Continue Exploring (your strongest genre/keyword) · From Your Watchlist (now streaming). A "Rate some titles" prompt appears when there is no feedback yet.
2. **Search:** text search plus a filter sheet: type, genres (multi, AND/OR), years, IMDb and TMDB minimums, runtime, providers (multi), availability classes, person, language, country, certification, watched/watchlist/favorites, sort (personal score, popularity, rating, release date). Saved searches are supported.
3. **Assistant:** chat UI with example prompts. Result cards link to detail pages and show the AI's reason next to the local score.
4. **Watchlist:** sort by date added, score, rating or runtime. Filter by "streamable now" or type. Mark items watched or rate them. "More like this".
5. **Library:** rated, watched, favorites, not interested, and full history.
6. **Settings:** Streaming Services (search all providers, mark subscriptions and channels, region, availability toggles) · API Keys · Taste Profile · Recommendation Weights · Backup & Restore · About & Attribution.
7. **Title detail:** backdrop, poster, title/year/runtime/certification, genres, **availability panel at the top** (big "✓ Included with Netflix" or "✗ Not on your services: rent $3.99 at Apple TV"), separate TMDB and IMDb ratings with vote counts, synopsis, trailer button, director, writers, cast, seasons (TV), your rating and feedback controls, recommendation explanation with score breakdown, similar titles.
8. **Feedback sheet:** 1–10 rating, thumbs, favorite, watched, aspect chips ("What stood out?"), notes.

---

## 8. Build, release and updates

- `.github/workflows/android-release.yml`: runs on tags `v*` (creates a GitHub Release with the APK attached) and on manual dispatch. It runs `npm ci` → typecheck → tests → `expo prebuild` → `./gradlew assembleRelease` → signs with the keystore from secrets → uploads `haasewald-movies-vX.Y.Z.apk`.
- **The signing key is critical.** Android only installs an update over an existing app when both are signed with the same key. If it's lost, you must uninstall, which deletes your data unless you've exported a backup. The keystore lives in GitHub Secrets, and a backup copy should go somewhere safe.
- The version code is derived from the tag, so each release installs as an update.
- **Backup/restore:** exports all user tables (not caches, not keys) to a JSON file through the Android share sheet. Import merges or replaces.

## 9. Testing strategy

- **Unit tests (Jest, Node):** availability classification (Prime, channels, AMC+, free/ads, regions), profile learning (reason-aware attribution), scoring and explanations, criteria→discover param building, rule-based NL parser, AI pick validation (hallucinated ids dropped), backup round-trip.
- **Static:** `tsc --noEmit` in CI.
- **Bundle check:** `expo export --platform android` verifies the JS bundle builds.
- **Device:** install the APK from the Release, then work through `docs/TESTING.md`. Device testing can't run in the build container, so it is listed as unverified until done on a phone.

## 10. Known limitations (stated up front)

- No "date added to service" data anywhere in the free tier, so "Recently Added" is approximated as "New releases on your services".
- Pacing, tone and "satisfying ending" are not in any database. They are learned from *your* aspect tags plus keyword hints, and the AI can reason about them only from overviews and keywords, which is weaker than for genre.
- An IMDb-rating filter on large result sets is limited by OMDb's 1,000/day free quota.
- Provider "links" are provider search pages unless the optional Streaming Availability key is configured.
- A private GitHub repo means you must be signed in to GitHub on the phone to download Release APKs.

---

## 11. Status and decisions (updated December 2026)

**Decisions made with the owner**
- **AI is off for now.** The app works fully without it, and the Assistant uses the built-in request parser. Your Claude subscription can't be used by apps; the developer API is billed separately. AI can be added later with an Anthropic key.
- **Services:**

  | Type | Services |
  |---|---|
  | Direct subscriptions (none through Amazon) | Amazon Prime (membership), AMC+ (with Shudder), Paramount+, Peacock, Hulu, Disney+, HBO Max, Starz, Apple TV (formerly Apple TV+), Netflix |
  | Free | Tubi, Plex, The Roku Channel, Pluto TV, Crackle, Fandango at Home (free section) |

- **Channel listings count for direct subscriptions.** For example, a title listed only as "AMC+ Amazon Channel" counts as included when you pay AMC+ directly, and is always **shown as "AMC+"**. Channels for services you don't pay for stay hidden. This setting is on by default and can be switched off.
- **Free services you pick count like subscriptions.** Free services you didn't pick stay hidden unless you turn on "Free with ads".
- **Second availability source:** Streaming Availability API (free tier). It's supported; the owner still needs to add the key (Settings → API Keys).
- **Updates:** the app checks GitHub Releases each time it's opened. If a newer version exists, it asks in the app with "Later" and "Update now". There are no system notifications. Android still asks you to confirm the install.
- **Repository is public** (so the app can read Releases without a token). Commit emails use the owner's private GitHub address.
- **Releases** are published automatically when `version` in `package.json` changes. They're signed with the owner's permanent key, and the build verifies the key fingerprint.

**Phase status**

| Phase | Status |
|---|---|
| 1. Foundation | Done |
| 2. Streaming availability | Done. The second source is waiting on the owner's free key. |
| 3. Personalization | Done |
| 4. AI assistant | Built, but **off by owner's choice**. The built-in assistant is active. |
| 5. Polish and testing | 98 automated tests (logic plus every screen rendered); device testing in progress with the owner |
| 6. Release | v0.1.0 installed on the owner's phone; updates through the in-app prompt |

**Added after the first release** (v0.1.2 to v0.1.7)
- Seen tracking: "Seen it?" on lists, an eye on posters, the Seen tab, and a Not seen / Seen / Both selector on Home and Search. Redesigned movie page (title on the image, Seen check, description first).
- Pick Something for Tonight: one-at-a-time picker.
- Import from IMDb (ratings or watchlist CSV) and Letterboxd (ratings, watched or watchlist CSV). Matching uses TMDB `/find` by IMDb id or title + year. Existing ratings are never overwritten.
- Household: more people (schema v2 `people`, `person_ratings`). "For: Me / them / Both of us" on Home. The combined taste averages likes, and a strong dislike from either person counts in full.
- TV episode tracking (schema v3 `episodes_seen`): season checklists, "Next up", and a Continue Watching row.
- Code-review fixes: search covers all listings of a service (`expandProviderIds`), the seen list honors ratings and thumbs, backups from newer app versions are refused, and a cache-refresh timing bug is fixed.

**Waiting on the owner:** the Streaming Availability key (second source), then "Leaving soon" warnings built on its expiry data.
