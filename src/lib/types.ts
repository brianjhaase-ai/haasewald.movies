export type MediaType = 'movie' | 'tv';

export interface Person {
  id: number;
  name: string;
  role?: string; // character or job
  profilePath?: string | null;
}

export interface Video {
  key: string;
  site: string;
  type: string;
  name: string;
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string | null;
  posterPath?: string | null;
}

/** Compact item used in lists (search results, discover rows). */
export interface TitleSummary {
  mediaType: MediaType;
  id: number;
  title: string;
  originalTitle?: string;
  overview?: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  releaseDate?: string | null;
  year?: number | null;
  genreIds: number[];
  tmdbRating?: number | null;
  tmdbVotes?: number | null;
  popularity?: number | null;
  originalLanguage?: string | null;
}

/** Full, normalized title detail built from TMDB (and optionally OMDb). */
export interface TitleDetail extends TitleSummary {
  genres: { id: number; name: string }[];
  runtime?: number | null; // minutes (movie runtime or typical episode runtime)
  tagline?: string | null;
  status?: string | null;
  imdbId?: string | null;
  spokenLanguages: string[];
  originCountries: string[];
  certification?: string | null;
  cast: Person[];
  directors: Person[];
  writers: Person[];
  creators: Person[];
  keywords: { id: number; name: string }[];
  videos: Video[];
  seasons?: SeasonSummary[];
  numberOfSeasons?: number | null;
  numberOfEpisodes?: number | null;
  homepage?: string | null;
}

export interface ExternalRatings {
  imdbRating?: number | null;
  imdbVotes?: number | null;
  rottenTomatoes?: string | null;
  metacritic?: string | null;
  fetchedAt: number;
}

// ---------- Availability ----------

export type Monetization = 'flatrate' | 'free' | 'ads' | 'rent' | 'buy';

export interface ProviderOffer {
  providerId: number;
  providerName: string;
  logoPath?: string | null;
  monetization: Monetization;
  displayPriority?: number;
  /** Explicit add-on channel flag (when the source says so); otherwise inferred from the name. */
  channel?: boolean;
  /** Optional direct deep link (only from sources that provide one). */
  link?: string | null;
  price?: string | null;
  /** When it leaves this service (unix seconds), if the source says so. */
  expiresOn?: number | null;
}

export interface RawAvailability {
  region: string;
  source: 'tmdb-justwatch' | 'streaming-availability';
  offers: ProviderOffer[];
  /** Page link provided by the source (TMDB: its own watch page). */
  pageLink?: string | null;
  fetchedAt: number;
}

export type AvailabilityClass =
  | 'included'
  | 'free_ads'
  | 'channel'
  | 'not_subscribed'
  | 'rent'
  | 'buy'
  | 'unknown';

export interface ClassifiedOffer extends ProviderOffer {
  cls: AvailabilityClass;
  /** Your service's name/logo when this offer counts as yours (e.g. "AMC+"). */
  displayName?: string;
  displayLogo?: string | null;
  /** Human explanation of why it got this class. */
  reason: string;
}

export interface AvailabilitySummary {
  best: AvailabilityClass;
  offers: ClassifiedOffer[];
  includedProviders: string[];
  source: RawAvailability['source'];
  region: string;
  fetchedAt: number;
  pageLink?: string | null;
  verification?: 'verified' | 'disagree' | 'unverified';
  verificationNote?: string;
}

export interface Subscription {
  providerId: number;
  name: string;
  logoPath?: string | null;
  isChannel: boolean;
}

export interface AvailabilityPrefs {
  region: string;
  includeFreeAds: boolean;
  includeChannels: boolean; // channels you don't subscribe to
  includeRent: boolean;
  includeBuy: boolean;
  /** Treat "X Amazon Channel" as included if you subscribe to X standalone. */
  channelEquivalence: boolean;
  /** Services you said don't work for you (e.g. a library app you can't sign up for): never suggested. */
  blockedServices?: BlockedService[];
}

export interface BlockedService {
  providerId: number;
  name: string;
}

// ---------- User data ----------

export interface UserTitle {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  year?: number | null;
  rating?: number | null; // 1-10
  thumb?: -1 | 0 | 1;
  favorite?: boolean;
  watched?: boolean;
  watchedAt?: string | null;
  watchlist?: boolean;
  watchlistAddedAt?: string | null;
  notInterested?: boolean;
  skipped?: boolean;
  notes?: string | null;
  feedback?: string | null;
  tags?: string[];
  updatedAt?: string;
}
