Version 2.5.1: faster and lighter

- Family members' ratings count in group picks sooner: when their ratings arrive, this phone fetches the film details it needs right away (up to 200 at a time) instead of 40 per app start.
- Big imports and Letterboxd syncs no longer make the app recalculate everyone's tastes after every single title; it happens once at the end.
- Household sharing stops re-uploading your ratings every couple of minutes when nothing changed (still refreshed twice a day), which saves mobile data.
- Once the updated Firebase rules are published, phones also stop downloading everyone's lists when nobody changed anything: a tiny check first, a full download only when something changed (and at least every 10 minutes). Until then it works as before.

Version 2.5.0: tell the app a service doesn't work for you

- "Not for me" (on a title and in Pick for tonight) now lists the services the title is on, e.g. "Hoopla doesn't work for me". Tick one and nothing on that service is suggested again. Ticking only a service doesn't mark the title itself as not for you.
- Settings > Streaming services lists the services you turned off; tap one to allow it again.
- Picking for several people no longer washes out each person's taste: a taste only one of you has (say, superhero films) now counts instead of being averaged away, while anyone's strong dislike still rules a title out. Each person's favourites take turns driving "titles like ones you loved", and runtimes cover everyone's.
- Pick for tonight now also draws on well-loved, highly rated films, not only on what's popular this week.
- Pick for tonight: Claude sorts the picks once per visit, as soon as Pick opens (about 2¢ on Sonnet), while you look at the first one. After that, tap Help me choose whenever you want Claude to reshuffle the next 25. The automatic re-sort after every 3 skips is gone. The Settings switch is on by default; without a saved Anthropic key the phone's free AI does it.

Version 2.4.2: Letterboxd reviews come in as notes

- Import now reads Letterboxd reviews.csv: each written review is saved as the title's private note (an existing note is kept and the review added below it), with its rating if the title has none yet.
- The Import screen lists each Letterboxd file and what it brings in (ratings, every film seen, reviews, watchlist).

Version 2.4.1: Letterboxd checks every time the app opens

- The Letterboxd sync now runs every time the app is opened or brought back (at most once every 5 minutes), instead of every few hours.

Version 2.4.0: Letterboxd stays in sync by itself

- Settings > Import > Keep in sync with Letterboxd: type a Letterboxd username once (no password; the profile must be public). Each new rating logged on Letterboxd then comes into the app by itself every time the app is opened or brought back (at most once every 5 minutes), plus a Sync now button. Works for you, or for someone added on this phone (pick them under Import for).
- Uses the public feed of recent entries (about the last 50), matched by TMDB id; for the full history import ratings.csv once.
- A rating changed on Letterboxd follows; a rating changed in this app is never overwritten.
- Android app only.

Version 2.3.0: import ratings for another person

- Settings > Import now has "Import for": pick Me or anyone you added on this phone, then bring in their Letterboxd or IMDb ratings.csv. Their ratings build their own taste profile, used when you choose them under Who's watching, "Both of us", or name them in Ask.
- People who use the app on their own phone should import on their own phone; it shares through the household.

Version 2.2.4: full 1-10 rating buttons

- The quick-rate screen now offers every rating from 1 to 10 (it used to skip 1 and 3 and start at 2).

Version 2.2.3: Horror for TV

- TV now has a Horror choice in Filters, and Ask understands "scary" or "horror" for TV shows. TMDB (the movie database the app uses) has no Horror category for TV, so the app finds horror shows by their horror tags instead.

Version 2.2.2: fixes from an independent code review

- Ask no longer mistakes ordinary words for a family member's name ("dark" for Mark, "like" for Mike, "seen" for Sean, "brain" for Brian, "will"); misspellings like Jamie/Jaime still work.
- "From the AFI list", "on my list of favorites" or "added to the queue" no longer switch Ask to the watchlist; "we", "us" or "US" no longer mean the whole family (use "all of us", "none of us", "the family").
- Watchlist requests include TV as well as movies unless you say which.
- Ask's list keeps following a new answer reliably (timers no longer cancel each other).
- iPhone: the invite code now arrives filled in on the setup screen; Add to Home Screen keeps the icon on any page; iPads get the web invite; the web workflow runs the type check and tests before publishing.

Version 2.2.1: new family members start with the family's streaming services

- A phone that joins the household with no services selected now starts with the family's list (the longest list among the other members), and can still change it. Region and the "free with ads / rentals" switches are not copied.

Version 2.2.0: iPhone web version (first step)

- The app now also builds as a website that can be added to an iPhone home screen (a separate workflow publishes it; Android is unchanged). It leaves out Ask and the AI settings on the web, and keeps Search, Pick for tonight, ratings, the watchlist and family sharing.
- Backup and ratings import work in the browser (download and upload a file); trailers open on YouTube.
- Keys are kept in a small shared helper (secureKv) instead of calling the phone's secure store directly.

Version 2.1.5: Ask scrolling and who answered

- Fixed: the Ask list jumped back to the bottom whenever a poster loaded, so you could not scroll up. It now follows new answers only briefly and stops as soon as you scroll.
- Each answer now says who chose the picks: "Claude chose these", "Phone AI chose these", or "AI read your request; the app ranked these" when the AI's picking step did not run.

Version 2.1.4: Ask knows the whole family

- "Something Casey, Jamie and I would like that none of us have seen": Ask now ranks for everyone named (or for the whole household with "we", "us", "all of us", "none of us") and leaves out anything any of you has seen or rated. Before, it only did this for two people.
- The wrong warnings ("the app cannot read their watch histories", "no profile in the app", "broadAppeal") are gone: Claude is told the app handles all of that, and any such caveat it still writes is hidden.

Version 2.1.3: names can be misspelled

- Ask recognises a family member even when the name is typed a little differently (Jamie for Jaime, a swapped or missing letter), so "something Jamie would like" or "on mine and Jamie's watchlist" connects to the right person.

Version 2.1.2: cleaner watchlist answers

- Ask's watchlist answers no longer show the AI's out-of-date caveats ("cannot read your watch lists"), and a name like "Jamie" in a watchlist request is used to rank for that person, not to look up titles whose notes mention them. "Searched:" now says your shared watchlist. Genres you ask to leave out are respected.

Version 2.1.1: Ask understands the watchlist

- Ask "find me a movie that's on both mine and Jamie's watchlist" (or "from our watchlist") now looks only at the shared watchlist, ranks it for both of your tastes and leaves out what either of you has seen. Before, Ask had no idea the watchlist existed and said it had no access. Genres, length and years in the request still narrow it down.

Version 2.1.0: Claude with your own Anthropic key

- Save an Anthropic key (Settings › API Keys) and Claude answers everywhere the app uses AI: Ask (understanding the request, choosing and explaining the picks), Pick for tonight's "Help me choose" and its re-sort after every 3 skips, and Profile's taste review. Before, a key was only used on phones without a built-in AI.
- Settings › AI Assistant: "Use Claude (your Anthropic key)" switch (on when a key is saved; off = the phone's free AI) and the model choice. Sonnet 5.5 is now the default (about 2 cents a request); A Sonnet | Haiku switch picks the model (Haiku: about a tenth of a cent, simpler picks); Opus is no longer offered.
- New switch "Claude re-sorts Pick for tonight after 3 skips", off by default: Claude is then only asked (and only costs money) when you tap Help me choose. Search is always free.
- Ask understands content words better: "a gritty Western with a lot of gore" now asks for dark and violent Westerns, with Claude and with the free built-in reader.
- If Claude can't be reached (no connection, no credit), the app falls back to the phone's AI or its own reader.

Version 2.0.9: easier years, several decades at once

- Search › Filters › Release years: tap the year to type it (e.g. 1985). Holding − or + keeps going and speeds up, on every − / + setting in Filters.
- Decades are buttons you can combine: tap 1980s and 1990s and both stay on (1950s to 2020s). Picking decades replaces From/To, and typing a year replaces the decades.

Version 2.0.8: choose the length

- Pick for tonight: the "Under 2 hours" switch is now a row of length choices: Any length, Under 90 min, Under 2 hours, Under 2½ hours (for TV shows: episodes up to 30 or 60 minutes).
- Search › Filters › Runtime has quick buttons too: Under 90 min, Under 2 hours, Under 2½ hours and Epic (2½ hours+), next to the exact minute settings.

Version 2.0.7: Watching alone

- Pick for tonight has a "Watching alone" switch (shown when only Me is picked under Who's watching). Turned on, films you'd like that the rest of the household wouldn't come first: anything someone in the family rated well is left out, ones that fit their taste move down, and ones they'd dislike move up. Each card says why, e.g. "Not Jamie's kind of film" or "Jamie didn't like it". It works from the family's own ratings in Household.

Version 2.0.6: an actor's other films, with posters

- Tap a face in the Cast row (or someone in the "See all" pop-out) and the pop-out shows that person: a big photo, then posters of what they directed and acted in, most popular first. Ones you've seen are marked "Seen". Tap a poster to open it; "On my services" searches for their titles you can stream; "All cast" goes back to the list.

Version 2.0.5: cast with photos, Ask uses your notes

- Ask reads your private notes (Rate it › Private notes). Write "Good for Casey" on a title, then ask "show me a movie Casey would like": the titles you noted for Casey come first, then more like them. Notes such as "not for Casey" or "Casey hated it" are left out.

- A title's page has a Cast row right under the plot: the main actors with their photos and who they play (swipe sideways for more). Tap someone to see their other films and shows. "See all" next to the Cast heading pops out the whole cast with bigger photos.

Version 2.0.3: Pick for tonight follows your taste, director search, Ask understands "or" and "sexy"

- Pick for tonight now starts from your favourite genres (for example Horror, if that's what you rate highest) and from films like the ones you rated highest, instead of the most popular films on your services. Family/animated films and superhero films are left out unless you've liked some. Weak matches (under 45%) only show up after the strong ones run out.
- Search: typing a person's full name (e.g. "Christopher Nolan") now lists the films and shows they directed first, then ones they wrote or acted in, followed by the usual title matches.
- Ask: "thriller or horror" now means either genre (it used to require both).
- Ask: "sexy", "steamy", "erotic" or "sensual" look for titles with sex / nudity the same way the Search filter does; "no nudity", "no violence" or "not scary" leave those out.
- Ask: when Google's content filter on the phone refuses to rank the results, the app asks it again without your wording and the plot summaries; if it still refuses, a plain note says so and the app ranks them itself.
- Ask: the top of the screen no longer shows stray text from the list scrolling underneath.

Version 2.0.2: trait filters that work, more results on screen

- Search › Filters › Traits: looking for a trait now asks the film database for titles tagged with it (for Sex / nudity: "nudity", "sex scene", "erotic thriller"…; Scary, Romance and Action use their genre), so the results really have it. Only a title clearly showing a second trait you look for is kept. Avoiding a trait leaves its tagged titles out of the search itself.
- Search results are more compact, so 5–6 fit on the screen instead of 3. The eye button marks a title as seen.

Version 2.0.1: Ask opens again, traits in Search filters, best matches first on Home

- Fixed "Ask for something specific" on Home jumping straight back to Home instead of opening Ask.
- Search › Filters has a new Traits section: Violence, Gross / disturbing, Scary, Sex / nudity, Dark, Sad, Romance and Action. Tap one to switch between open to it, ✓ looking for it, and ✕ avoid it. Looking for a trait also shows it when it's in "Never show me".
- "Not for me" no longer lists those traits as reasons ("Too much of…" is gone), since sometimes they're exactly what you want.
- Every row on Home now shows your best matches first (Top Rated, New Releases, Hidden Gems and the rest used to be sorted by public rating or popularity). Matches under 45% are left off Home unless a row would be nearly empty; Search still finds them. Mixing up genres in "Recommended for You" only reorders strong matches, so a weak one never jumps ahead.
- The app recognises violence and a dark tone from more clues (war and crime films, killers, revenge, kidnapping…).

Version 2.0: phone AI working, AI help in Quick pick, content ratings

- Includes everything listed under 0.1.29 below (it was never released on its own).

- Fixed the phone's built-in AI failing with "NoSuchMethodError … cancel$default" once Android had downloaded it: the app now includes the newer helper library Google's AI library was built with.

Version 0.1.29: learns content ratings (G, PG, PG-13, R)

- The app now knows each title's US rating (G, PG, PG-13, R, and the TV ones like TV-G and TV-MA) and learns from it: turn down three G films (and like none) and it stops showing G films. Ratings you like, such as R, count toward what it suggests.
- Profile › Taste Profile › Never show me has a new "Content ratings" row: tap Rated G, PG, PG-13 or R to leave them out yourself; tap again to bring them back.
- Quick pick has a new "Help me choose" button. The AI (your phone's own, or Claude with your key) looks at the titles coming up next and at what you skipped or turned down tonight, then moves its 3 best picks to the front, each with "Why the AI picked this". It also does this by itself after every 3 skips, in the background while you look at the next title, so there is no waiting (it never starts the phone AI's one-time download on its own).
- The AI in Ask and Quick pick is now told your "Never show me" choices and the content ratings you lean to, and sees each title's rating.
- Your past ratings and "Not for me" choices are re-read once in the background so they count toward ratings and the separate sci-fi and fantasy traits.

Version 0.1.28: never show me, phone AI fix, ratings by the title

- New "Never show me" in Profile › Taste Profile: tick kinds of title (made for kids, animated, superheroes, horror, musicals, sci-fi, fantasy, romance and more) and they are left out of Home, Quick pick, Ask and suggestions. The app also ticks one by itself when you turn that kind down three times (with no likes for it), or pick it as the reason twice. Typing a title or picking that genre in Search still finds them.
- Published ratings (IMDb, or TMDB when IMDb isn't known) now show with a star on the top corner of every poster on Home and in lists, and above the title (with Rotten Tomatoes) on the title page, Home's top pick and Quick pick.
- Sci-fi and Fantasy are separate reasons now (in "Not for me", the rating screen and your taste profile).
- Fixed the phone's built-in AI failing with "NullPointerException": the app's release build was renaming a piece Google's AI library looks up by name, so the library never finished setting itself up.

Version 0.1.27: more reasons, English only, newer phone AI

- The phone's built-in AI uses Google's newest library (October 2026). The older one failed on a Pixel 11 with "NullPointerException". If it still fails, the AI Assistant card shows where.
- New setting in Profile › Home & search defaults: Languages, All languages or English only. With English only, Home, Quick pick, Ask and Search suggest only titles made in English (a language you pick in Search filters, a title you type, and your own lists still show everything).
- "Not for me" asks what puts you off, with 28 reasons in three groups (too much of…, not my kind of thing, it looks…), and you can pick several. It works the same on the title page and in Quick pick.
- Rating a title has many more reasons: 14 things you liked, 18 things you didn't, and 26 ways to describe it (scary, sad, sex/nudity, swearing, superheroes, subtitles, made for kids, and more).
- The app spots more of these on titles you haven't seen (horror, animation, superheroes, foreign language, older films…), so your reasons change what it suggests.

Version 0.1.26: phone AI check

- Profile › AI Assistant now shows what the phone says about its built-in AI (its answer, the reason, the AICore version and the phone model), with a Try again button, whenever the phone's AI isn't ready.
- The release build keeps Google's on-device AI library intact.

Version 0.1.25: fewer tabs

- The Diary tab is gone. To find something you've seen, use Search with the "Seen" chip; to change a rating or undo "Not for me", open the title.

Version 0.1.24: free AI on your phone

- "Ask for something specific" and the Taste Profile review now use your phone's built-in AI (Gemini Nano) when the phone has it: free, private, works with no signal. No Anthropic key needed.
- Phones without it keep using the app's own request reader (or an Anthropic key, if one was added).
- The first time, Android may need to download the AI once.
- The app now needs Android 8.0 or newer.

Version 0.1.23: leaving soon and family stats

- Leaving soon: titles on your watchlist that are about to leave your streaming services. Home shows a card when something leaves within two weeks, the Watchlist marks each one ("Leaves Netflix in 5 days"), and title pages show the date. Needs the Streaming Availability key.
- Family stats (Home or Profile): what each of you watched this month, favorite genres, how often you agree, the titles you both loved and the ones you disagreed on.
- The data line at the bottom of Home now mentions Streaming Availability when it's being used.
- The Seen tab is now called Diary: everything you've seen and rated, with a line explaining that your ratings shape your picks.

Version 0.1.22: smoother and smaller

- Pick something for tonight is prepared in the background a few seconds after the app opens, so it's ready when you tap it.
- Coming back to the app after half an hour or more quietly refreshes Home (your last picks stay on screen meanwhile).
- Screens redraw only what changed, so scrolling and tapping feel smoother.
- Smaller app download: unused pictures and image decoders are left out.

Version 0.1.21: faster again

- Title information (plot, cast, genres) is kept for weeks instead of a day; only where it streams is refreshed daily, with a much smaller download.
- Pick something for tonight loads further ahead and downloads the next posters early, so tapping on is instant.
- The app opens faster: housekeeping (backup, cleanup, household sync, update check) waits a few seconds.
- Saving downloaded information is done in batches, so scrolling stays smooth while Home loads.
- The big picture at the top of Home is downloaded at the size your screen needs.

Version 0.1.20: trailers in the app, and a faster app

- Watch trailer now plays right inside the app instead of opening YouTube. Switch between trailers, teasers and clips, and tap the full-screen button for full screen.
- If a video's owner doesn't allow it to play inside apps, there's a one-tap "Watch on YouTube".
- Home opens instantly with your last picks, then quietly refreshes ("Updating…").
- Faster overall: movie details are stored much smaller, Home checks fewer titles, and title pages load ratings and streaming info at the same time.

Version 0.1.19: movie night poll

- Movie night poll: on Home, tap Movie night poll. Add up to 5 options (or tap "Suggest picks for all of us"), everyone votes on their own phone, and the winner shows once all have voted. You can also add titles from any title page or your Watchlist.
- New on your services: once a week Home shows what arrived on your streaming services that matches your taste. Tap it to see the full list.

Version 0.1.18: watching together

- Who's watching? On Home and in Pick for me, tap any mix of people (you, your wife, others) to get picks you'd all like. Anything one of you dislikes or has seen is left out.
- Long-press any poster on Home to see why it was picked, or to mark it Not for me or add it to the Watchlist.
- More variety: recommendations no longer fill up with one genre.
- Watchlist shows who added each title and who in the family has already seen it.
- Automatic daily backup (Profile → Backup & Restore): saves a backup file to a folder you choose, like Download, once a day. It survives uninstalling.
- Reinstalling now also brings back your taste tags and streaming services when you rejoin your household. Old leftover entries are cleaned up.
- Clear message when there's no internet, instead of an empty Home.
- The version number is shown at the bottom of the Profile tab.
- Faster: Home no longer rebuilds every two minutes, and movie details load from memory.

Version 0.1.17: invites that just work

- Invite link is now a normal web link that opens in any messaging app. It installs the app (or opens it) and fills in the household code automatically.
- The welcome screen always offers "Join your family's household", even when the keys came from the family.
- Inviting before you have a household starts one first, so the invite always includes the join code.
- If you open an invite while already in another household, the app offers to switch.
- Household sync now runs every two minutes while the app is open, so new members show up on their own.
- "Both of us" now means you and the family member on their own phone.
- Reinstalling no longer loses your ratings: rejoin your household with the same name and your ratings, seen movies and Not for me picks come back (the watchlist is shared anyway).
- No more duplicate people after a reinstall, and leaving a household while offline finishes once you're back online.
- Fixes: a sync could undo "Leave household"; a quick double tap in Pick for me skipped two picks.

Version 0.1.16: Not for me

- Pick for me: new Not for me button. Tell it you're not interested (optionally why: too violent, too slow…) and it shows fewer like that.
- Pick for me: the Save button is now labeled Add to Watchlist.
- Pick for me no longer runs out. It keeps loading more matches as you go.

Version 0.1.15: the Family Feature look

- New app icon: the Family Feature logo (clapperboard, family and film strip).
- The app now uses the logo's navy, white and gold colors throughout.
- The logo appears next to the name on Home and on the About page.
- Shorter invite message: an install link and, if you have a household, a join link.
- Family members are never asked for API keys: a new phone takes them from the family automatically (after the owner's phone has opened this version once).
- An invite link opens straight to joining the household.
- Mark What You've Seen: pick a genre, search for titles by name, and the list keeps loading as you scroll (it never runs out, and "Haven't seen it" is remembered).
