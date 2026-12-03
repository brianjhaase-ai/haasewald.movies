/* Sample data for the design preview only (never shipped in the app). */
export const IMG_BASE = 'http://localhost:8099/img';

type P = [number, string, string?];
export interface Sample {
  id: number;
  mt: 'movie' | 'tv';
  title: string;
  year: number;
  genres: [number, string][];
  runtime: number;
  rating: number;
  votes: number;
  overview: string;
  tagline?: string;
  director?: string;
  cast: string[];
  keywords: string[];
  flatrate?: P[];
  free?: P[];
  ads?: P[];
  rent?: P[];
  seasons?: number[];
  cert?: string;
}

const NETFLIX: P = [8, 'Netflix'];
const PRIME_ADS: P = [2100, 'Amazon Prime Video with Ads'];
const AMC_CH: P = [528, 'AMC+ Amazon Channel'];
const MAX: P = [1899, 'HBO Max'];
const HULU: P = [15, 'Hulu'];
const TUBI: P = [73, 'Tubi TV'];
const APPLE_STORE: P = [2, 'Apple TV Store'];
const AMZ_VIDEO: P = [10, 'Amazon Video'];
const PEACOCK: P = [386, 'Peacock Premium'];
const STARZ_CH: P = [1855, 'Starz Amazon Channel'];

export const SAMPLES: Sample[] = [
  { id: 1, mt: 'movie', title: 'Wind River', year: 2017, genres: [[80, 'Crime'], [9648, 'Mystery'], [53, 'Thriller']], runtime: 107, rating: 7.4, votes: 6900, cert: 'R', director: 'Taylor Sheridan', cast: ['Jeremy Renner', 'Elizabeth Olsen', 'Graham Greene'], keywords: ['fbi', 'snow', 'murder', 'native american reservation'], overview: 'An FBI agent teams with the town’s veteran game tracker to investigate a murder that occurred on a Native American reservation.', tagline: 'Nothing is harder to track than the truth.', flatrate: [AMC_CH], rent: [APPLE_STORE] },
  { id: 2, mt: 'movie', title: 'Sicario', year: 2015, genres: [[28, 'Action'], [80, 'Crime'], [53, 'Thriller']], runtime: 121, rating: 7.4, votes: 9800, cert: 'R', director: 'Denis Villeneuve', cast: ['Emily Blunt', 'Benicio del Toro', 'Josh Brolin'], keywords: ['drug cartel', 'border', 'fbi'], overview: 'An idealistic FBI agent is enlisted by a government task force to aid in the escalating war against drugs at the border area between the U.S. and Mexico.', flatrate: [NETFLIX] },
  { id: 3, mt: 'movie', title: 'Hell or High Water', year: 2016, genres: [[80, 'Crime'], [18, 'Drama'], [37, 'Western']], runtime: 102, rating: 7.4, votes: 5100, cert: 'R', director: 'David Mackenzie', cast: ['Chris Pine', 'Ben Foster', 'Jeff Bridges'], keywords: ['bank robbery', 'texas', 'brothers', 'neo-western'], overview: 'Two brothers rob a string of banks across West Texas to save their family ranch, while a soon-to-retire Texas Ranger closes in.', flatrate: [PRIME_ADS] },
  { id: 4, mt: 'movie', title: 'Prisoners', year: 2013, genres: [[18, 'Drama'], [53, 'Thriller'], [80, 'Crime']], runtime: 153, rating: 8.1, votes: 11500, cert: 'R', director: 'Denis Villeneuve', cast: ['Hugh Jackman', 'Jake Gyllenhaal', 'Viola Davis'], keywords: ['kidnapping', 'detective', 'pennsylvania'], overview: 'When his daughter and her friend go missing, a father takes matters into his own hands while police pursue multiple leads.', flatrate: [MAX] },
  { id: 5, mt: 'movie', title: 'No Country for Old Men', year: 2007, genres: [[80, 'Crime'], [18, 'Drama'], [53, 'Thriller']], runtime: 122, rating: 7.9, votes: 12000, cert: 'R', director: 'Joel Coen', cast: ['Tommy Lee Jones', 'Javier Bardem', 'Josh Brolin'], keywords: ['texas', 'hitman', 'neo-western', 'drug money'], overview: 'A hunter stumbles on a drug deal gone wrong and more than two million dollars in cash near the Rio Grande.', flatrate: [PEACOCK] },
  { id: 6, mt: 'movie', title: 'Zodiac', year: 2007, genres: [[80, 'Crime'], [18, 'Drama'], [9648, 'Mystery']], runtime: 157, rating: 7.5, votes: 10500, cert: 'R', director: 'David Fincher', cast: ['Jake Gyllenhaal', 'Mark Ruffalo', 'Robert Downey Jr.'], keywords: ['serial killer', 'san francisco', 'journalist'], overview: 'A San Francisco cartoonist becomes obsessed with tracking down the Zodiac Killer.', flatrate: [NETFLIX] },
  { id: 7, mt: 'movie', title: 'The Town', year: 2010, genres: [[80, 'Crime'], [18, 'Drama'], [53, 'Thriller']], runtime: 125, rating: 7.2, votes: 7600, cert: 'R', director: 'Ben Affleck', cast: ['Ben Affleck', 'Rebecca Hall', 'Jeremy Renner'], keywords: ['heist', 'boston', 'bank robbery'], overview: 'A career criminal falls for a bank manager his crew has taken hostage, while an FBI agent closes in.', free: [TUBI] },
  { id: 8, mt: 'movie', title: 'Blue Ruin', year: 2013, genres: [[53, 'Thriller'], [80, 'Crime']], runtime: 90, rating: 6.9, votes: 1100, cert: 'R', director: 'Jeremy Saulnier', cast: ['Macon Blair', 'Devin Ratray'], keywords: ['revenge', 'slow burn', 'virginia'], overview: 'A mysterious outsider’s quiet life is turned upside down when he returns to his childhood home to carry out an act of vengeance.', ads: [TUBI] },
  { id: 9, mt: 'movie', title: 'Heat', year: 1995, genres: [[80, 'Crime'], [18, 'Drama'], [28, 'Action']], runtime: 170, rating: 7.9, votes: 7300, cert: 'R', director: 'Michael Mann', cast: ['Al Pacino', 'Robert De Niro', 'Val Kilmer'], keywords: ['heist', 'los angeles', 'detective'], overview: 'Obsessive master thief Neil McCauley leads a top-notch crew on various daring heists while a dogged detective closes in.', flatrate: [STARZ_CH], rent: [AMZ_VIDEO] },
  { id: 10, mt: 'movie', title: 'Mud', year: 2012, genres: [[18, 'Drama']], runtime: 130, rating: 7.1, votes: 2900, cert: 'PG-13', director: 'Jeff Nichols', cast: ['Matthew McConaughey', 'Tye Sheridan'], keywords: ['mississippi', 'fugitive', 'coming of age'], overview: 'Two young boys encounter a fugitive and form a pact to help him evade the vigilantes on his trail.', flatrate: [HULU] },
  { id: 101, mt: 'tv', title: 'True Detective', year: 2014, genres: [[80, 'Crime'], [18, 'Drama'], [9648, 'Mystery']], runtime: 60, rating: 8.3, votes: 3400, cert: 'TV-MA', cast: ['Matthew McConaughey', 'Woody Harrelson'], keywords: ['louisiana', 'detective', 'serial killer'], overview: 'Police investigations unearth the personal and professional secrets of those involved, both within and outside the law.', flatrate: [MAX], seasons: [8, 8, 8, 6] },
  { id: 102, mt: 'tv', title: 'Mindhunter', year: 2017, genres: [[80, 'Crime'], [18, 'Drama']], runtime: 55, rating: 8.4, votes: 2800, cert: 'TV-MA', cast: ['Jonathan Groff', 'Holt McCallany'], keywords: ['fbi', 'serial killer', '1970s'], overview: 'In the late 1970s, two FBI agents broaden the realm of criminal science by investigating the psychology of murder.', flatrate: [NETFLIX], seasons: [10, 9] },
  { id: 103, mt: 'tv', title: 'Fargo', year: 2014, genres: [[80, 'Crime'], [18, 'Drama']], runtime: 53, rating: 8.3, votes: 3700, cert: 'TV-MA', cast: ['Billy Bob Thornton', 'Martin Freeman'], keywords: ['minnesota', 'anthology', 'dark comedy'], overview: 'A close-knit anthology of crime stories, all set in the Midwest.', flatrate: [HULU], seasons: [10, 10, 10, 11, 10] },
  { id: 104, mt: 'tv', title: 'Justified', year: 2010, genres: [[80, 'Crime'], [18, 'Drama'], [37, 'Western']], runtime: 44, rating: 8.0, votes: 1300, cert: 'TV-14', cast: ['Timothy Olyphant', 'Walton Goggins'], keywords: ['kentucky', 'us marshal', 'neo-western'], overview: 'U.S. Marshal Raylan Givens is reassigned from Miami to his childhood home in eastern Kentucky.', ads: [TUBI], seasons: [13, 13, 13, 13, 13, 13] },
];

export const PROVIDERS = [NETFLIX, PRIME_ADS, [9, 'Amazon Prime Video'] as P, AMC_CH, [526, 'AMC+'] as P, MAX, HULU, PEACOCK, [531, 'Paramount Plus'] as P, [337, 'Disney Plus'] as P, [350, 'Apple TV'] as P, [43, 'Starz'] as P, STARZ_CH, TUBI, [300, 'Pluto TV'] as P, [207, 'The Roku Channel'] as P, [538, 'Plex'] as P, APPLE_STORE, AMZ_VIDEO];
