import { createOmdbClient } from './api/omdb';
import { createStreamingAvailabilityClient } from './api/streamingAvailability';
import { createTmdbClient } from './api/tmdb';
import { sqliteCache } from './db';
import { getSecret } from './secrets';

export const tmdb = createTmdbClient(() => getSecret('tmdb'), sqliteCache);
export const omdb = createOmdbClient(() => getSecret('omdb'), sqliteCache);
export const streamingAvailability = createStreamingAvailabilityClient(() => getSecret('rapidapi'), sqliteCache);
