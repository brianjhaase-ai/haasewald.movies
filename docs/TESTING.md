# Testing

## Automated (runs in CI on every push)

```bash
npm test            # Jest: domain logic + screen render tests
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint
```

**Screen tests** (`src/ui/__tests__/screens.test.tsx`) render every screen with the real engine and recommender over a fake data layer (no network, no database), once with realistic data and once with empty data. They fail on any crash or logged error. They also check key flows: a channel listing showing as "AMC+", free Tubi titles counting as included, the assistant answering without AI, and saving a rating.

**Logic tests** cover:

- **Availability classification:** Prime vs. "Amazon Video" rent/buy; Prime with ads; AMC+ standalone vs. the "AMC+ Amazon Channel" listing (strict by default, plus opt-in equivalence); subscribing to a channel directly; tier equivalence ("Netflix basic with Ads"); services you don't have; region handling; unknown availability; allowed-class settings.
- **Second source:** Streaming Availability parsing (subscription, add-on, rent, deep links, prices), garbage input, two-source verification.
- **Recommender:** rating→signal mapping; profile learning; reason-aware attribution (a dislike tagged "slow" blames pacing, not the genre); "liked the acting, hated the ending"; overrides (mute or manual weight); determinism; ranking (similar crime thriller > rom-com > slow burn); availability weight; popularity kept minor; explanations cite real rated titles; IMDb vs. TMDB quality source; weight changes; similarity.
- **Search:** rule-based request parser (including the spec's example requests), discover parameter building, monetization mapping.
- **Normalizers:** OMDb (separate rating sources, quota errors) and TMDB TV details.
- **AI grounding:** made-up candidate ids are discarded.
- **Backup:** export → import round trip, foreign files rejected, no keys in exports.
- **Feedback text:** tag suggestions ("loved the acting but the ending fell flat").

## Manual device checklist

Work through this after installing an APK.

| # | Check | Expected |
|---|---|---|
| 1 | First launch | Setup screen. TMDB key is tested before saving; an invalid key shows an error. |
| 2 | Pick services (e.g. Netflix, Amazon Prime Video) | Home loads rows; every card's dot is green (included). |
| 3 | Open a title that is only on an "… Amazon Channel" | Panel says "Needs an add-on channel", not "Included". |
| 4 | Settings → services: enable "Free with ads" | Home/Search now include blue "Free w/ ads" titles. |
| 5 | Search "Wind River" | Result shows; detail page has separate TMDB and IMDb boxes (IMDb needs an OMDb key). |
| 6 | Filters: Crime + Thriller, 2010+, IMDb 7+, ≤ 120 min | Every result matches; notes explain any filter that couldn't apply. |
| 7 | Rate 3 crime films 8–9, rate a rom-com 2 | Taste Profile shows Crime positive, Romance/Comedy negative; Home re-ranks. |
| 8 | Dislike a film tagged "Slow pacing" | Profile: "Slow pacing" goes strongly negative, genre barely changes. |
| 9 | Watchlist add/remove/mark watched; kill and reopen the app | State persists. |
| 10 | Assistant without an Anthropic key | Built-in parser answers with real titles and explanations. |
| 11 | Assistant with a key: "Find something similar to Hell or High Water" | AI-assisted picks; each card opens a real detail page. |
| 12 | Airplane mode, open a previously viewed title | Cached data shows; new searches show an offline error with Retry. |
| 13 | Backup → Replace restore on a fresh install | Ratings, lists and services return; keys must be re-entered. |
| 14 | Install a newer release APK over the old one | Installs as an update; data intact. |
