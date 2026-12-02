# Haasewald Movies

A personal Android app for finding something good to watch on the services you actually pay for.

- **Knows your subscriptions.** Every title is labeled **Included**, **Free with ads**, **Needs an add-on channel**, **Rent**, **Buy** or **Unknown**. A title isn't "included with Prime" just because it appears in Prime Video's storefront, and an "AMC+ Amazon Channel" listing only counts if you have that channel.
- **Learns your taste, visibly.** Ratings, thumbs, favorites, the watchlist and "not for me" all feed a local preference profile you can inspect and correct. Tag *why* you disliked something ("slow pacing") and it learns about pacing, not the whole genre.
- **Explains itself.** Example: "Because you liked Wind River (9/10) and Sicario (8/10): this shares Crime, fbi and border. Included with Netflix." Every claim comes from real data.
- **Search and filters:** genre (all/any, exclusions), years, IMDb/TMDB minimums, runtime, providers, availability type, people, language, country, rating, watched status, watchlist, favorites, personal match score. Searches can be saved.
- **AI Assistant (optional, Claude):** describe what you're in the mood for. It can only pick from real TMDB titles that the app has already checked against your services. Without a key, a built-in parser handles the same requests.
- **Private:** no account, no server. Your data lives in SQLite on the phone, keys are in encrypted storage, and you can back up and restore to a JSON file.

## Getting started

1. Install the APK from **Releases** (see [docs/RELEASING.md](docs/RELEASING.md)).
2. Get a free TMDB key: themoviedb.org → Settings → API. Enter it on first launch.
3. Pick your streaming services.
4. Optional:
   - OMDb key (free) for IMDb ratings.
   - Anthropic key for the AI assistant.
   - RapidAPI Streaming Availability key (free tier) for cross-checked availability and direct app links.

## Documentation

- [docs/PLAN.md](docs/PLAN.md): research findings, API choices and costs, architecture, schema, recommendation method, limitations
- [docs/RELEASING.md](docs/RELEASING.md): signing key, GitHub Actions builds, releases, installing and updating
- [docs/TESTING.md](docs/TESTING.md): automated tests and the device checklist

## Development

```bash
npm ci
npm test && npm run typecheck
npx expo run:android      # needs Android SDK + a device/emulator
```

Code layout:

- `src/lib`: domain logic, no UI (availability, recommender, search, APIs, DB)
- `src/ui`: shared components
- `src/app`: screens (expo-router)

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability data is provided by JustWatch. IMDb ratings via OMDb.
