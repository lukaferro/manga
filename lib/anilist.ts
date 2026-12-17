import { cache } from "react";
import { isValidEntityId, parseEntityId } from "./entity-id";
import type {
  Character,
  MediaCardData,
  MediaDetailResponse,
  MediaSeason,
  MediaType,
  Staff,
} from "./types";

const ANILIST_URL = "https://graphql.anilist.co";
const MAX_RATE_LIMIT_RETRIES = 4;

export class AniListError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AniListError";
    this.status = status;
  }
}

/**
 * Plain POST to AniList with no `cache` or `next.revalidate` options:
 * page-level ISR already caches the rendered output, so fetch-level Data Cache
 * entries would duplicate Vercel ISR/runtime cache writes.
 */
export async function anilistFetch<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const fetchInit: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
  };

  const request = () => fetch(ANILIST_URL, fetchInit);

  let res = await request();

  // AniList rate limits aggressively; honour Retry-After a couple of times
  for (let attempt = 0; res.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES; attempt++) {
    const retryAfter = Number(res.headers.get("Retry-After")) || 2;
    await new Promise((resolve) => setTimeout(resolve, Math.min(retryAfter, 10) * 1000));
    res = await request();
  }

  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.data) {
    const message = json?.errors?.[0]?.message ?? `AniList error ${res.status}`;
    throw new AniListError(message, res.ok ? 500 : res.status);
  }

  return json.data as T;
}

const CARD_FIELDS = `
  id
  type
  title {
    romaji
    english
    native
  }
  coverImage {
    large
  }
  averageScore
`;

const HERO_FIELDS = `
  id
  type
  title {
    romaji
    english
    native
  }
  coverImage {
    large
    extraLarge
  }
  averageScore
  bannerImage
  genres
  description(asHtml: false)
`;

export const MEDIA_DETAIL_QUERY = `
  query ($id: Int) {
    Media(id: $id) {
      id
      title {
        romaji
        english
        native
      }
      type
      format
      status
      description(asHtml: true)
      coverImage {
        extraLarge
        large
        medium
        color
      }
      bannerImage
      averageScore
      genres
      season
      seasonYear
      startDate {
        year
        month
        day
      }
      episodes
      chapters
      volumes
      duration
      source
      trailer {
        id
        site
      }
      studios {
        nodes {
          id
          name
        }
      }
      nextAiringEpisode {
        episode
        airingAt
      }
      externalLinks {
        id
        url
        site
      }
      characters(page: 1, perPage: 8, sort: [ROLE, RELEVANCE]) {
        edges {
          role
          node {
            id
            name {
              full
            }
            image {
              large
            }
          }
          voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
            id
            name {
              full
            }
            image {
              medium
            }
          }
        }
      }
      relations(page: 1, perPage: 12) {
        edges {
          relationType
          node {
            id
            type
            title {
              romaji
              english
              native
            }
            coverImage {
              large
            }
            averageScore
          }
        }
      }
      recommendations(page: 1, perPage: 8, sort: [RATING_DESC]) {
        nodes {
          mediaRecommendation {
            id
            type
            title {
              romaji
              english
              native
            }
            coverImage {
              large
            }
            averageScore
          }
        }
      }
    }
  }
`;

// Wrapped in React cache(): POST fetches aren't deduplicated automatically,
// and both generateMetadata and the page request the same media.
export const fetchMediaDetail = cache(async (id: number): Promise<MediaDetailResponse> => {
  const validId = parseEntityId(id);
  if (validId === null) return { Media: null };
  return anilistFetch<MediaDetailResponse>(MEDIA_DETAIL_QUERY, { id: validId });
});

export interface HomeMedia extends MediaCardData {
  coverImage: {
    large: string | null;
    extraLarge?: string | null;
  };
  bannerImage?: string | null;
  genres?: string[];
  description?: string | null;
}

export interface HomeSections {
  anime: {
    trending: HomeMedia[];
    season: HomeMedia[];
    top: HomeMedia[];
  };
  manga: {
    trending: HomeMedia[];
    popular: HomeMedia[];
    top: HomeMedia[];
  };
}

const HOME_PER_PAGE = 12;

const HOME_SECTIONS_QUERY = `
  query ($perPage: Int, $season: MediaSeason, $seasonYear: Int) {
    animeTrending: Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: [TRENDING_DESC], isAdult: false) {
        ${HERO_FIELDS}
      }
    }
    animeSeason: Page(page: 1, perPage: $perPage) {
      media(
        type: ANIME
        season: $season
        seasonYear: $seasonYear
        sort: [POPULARITY_DESC]
        isAdult: false
      ) {
        ${CARD_FIELDS}
      }
    }
    animeTop: Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: [SCORE_DESC], isAdult: false) {
        ${CARD_FIELDS}
      }
    }
    mangaTrending: Page(page: 1, perPage: $perPage) {
      media(type: MANGA, sort: [TRENDING_DESC], isAdult: false) {
        ${HERO_FIELDS}
      }
    }
    mangaPopular: Page(page: 1, perPage: $perPage) {
      media(type: MANGA, sort: [POPULARITY_DESC], isAdult: false) {
        ${CARD_FIELDS}
      }
    }
    mangaTop: Page(page: 1, perPage: $perPage) {
      media(type: MANGA, sort: [SCORE_DESC], isAdult: false) {
        ${CARD_FIELDS}
      }
    }
  }
`;

export async function fetchHomeSections(): Promise<HomeSections> {
  const year = new Date().getFullYear();
  const currentSeason = getCurrentSeason();

  const data = await anilistFetch<{
    animeTrending: { media: HomeMedia[] };
    animeSeason: { media: HomeMedia[] };
    animeTop: { media: HomeMedia[] };
    mangaTrending: { media: HomeMedia[] };
    mangaPopular: { media: HomeMedia[] };
    mangaTop: { media: HomeMedia[] };
  }>(HOME_SECTIONS_QUERY, { perPage: HOME_PER_PAGE, season: currentSeason, seasonYear: year });

  const valid = (list: HomeMedia[] | undefined) =>
    (list ?? []).filter((m) => isValidEntityId(m?.id));

  return {
    anime: {
      trending: valid(data.animeTrending?.media),
      season: valid(data.animeSeason?.media),
      top: valid(data.animeTop?.media),
    },
    manga: {
      trending: valid(data.mangaTrending?.media),
      popular: valid(data.mangaPopular?.media),
      top: valid(data.mangaTop?.media),
    },
  };
}

export function getCurrentSeason(): MediaSeason {
  const month = new Date().getMonth() + 1;
  if (month >= 1 && month <= 3) return "WINTER";
  if (month >= 4 && month <= 6) return "SPRING";
  if (month >= 7 && month <= 9) return "SUMMER";
  return "FALL";
}

export interface AiringScheduleItem {
  id: number;
  episode: number;
  airingAt: number;
  media: {
    id: number;
    type: MediaType;
    format: string | null;
    episodes: number | null;
    isAdult: boolean | null;
    title: { romaji: string | null; english: string | null; native: string | null };
    coverImage: { large: string | null; color: string | null };
  };
}

const AIRING_SCHEDULE_QUERY = `
  query ($page: Int, $from: Int, $to: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo {
        hasNextPage
      }
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: [TIME]) {
        id
        episode
        airingAt
        media {
          id
          type
          format
          episodes
          isAdult
          title {
            romaji
            english
            native
          }
          coverImage {
            large
            color
          }
        }
      }
    }
  }
`;

const MAX_SCHEDULE_PAGES = 6;

/** All episodes airing between two Unix timestamps (seconds). */
export async function fetchAiringSchedule(from: number, to: number): Promise<AiringScheduleItem[]> {
  const items: AiringScheduleItem[] = [];
  for (let page = 1; page <= MAX_SCHEDULE_PAGES; page++) {
    const data = await anilistFetch<{
      Page: { pageInfo: { hasNextPage: boolean }; airingSchedules: AiringScheduleItem[] };
    }>(AIRING_SCHEDULE_QUERY, { page, from, to });
    items.push(...data.Page.airingSchedules);
    if (!data.Page.pageInfo.hasNextPage) break;
  }
  return items.filter(
    (item) => item.media && isValidEntityId(item.media.id) && !item.media.isAdult,
  );
}

const MEDIA_THUMB_FIELDS = `
  id
  type
  title {
    romaji
    english
    native
  }
  coverImage {
    large
  }
  averageScore
`;

const CHARACTER_QUERY = `
  query ($id: Int) {
    Character(id: $id) {
      id
      name {
        full
        native
        alternative
      }
      image {
        large
      }
      description(asHtml: true)
      gender
      age
      bloodType
      dateOfBirth {
        year
        month
        day
      }
      favourites
      siteUrl
      media(sort: [POPULARITY_DESC], perPage: 24) {
        edges {
          characterRole
          node {
            ${MEDIA_THUMB_FIELDS}
          }
          voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
            id
            name {
              full
            }
            image {
              medium
            }
          }
        }
      }
    }
  }
`;

const STAFF_QUERY = `
  query ($id: Int) {
    Staff(id: $id) {
      id
      name {
        full
        native
        alternative
      }
      image {
        large
      }
      description(asHtml: true)
      primaryOccupations
      gender
      age
      dateOfBirth {
        year
        month
        day
      }
      dateOfDeath {
        year
        month
        day
      }
      yearsActive
      homeTown
      favourites
      siteUrl
      language: languageV2
      characterMedia(sort: [POPULARITY_DESC], perPage: 24) {
        edges {
          characterRole
          node {
            ${MEDIA_THUMB_FIELDS}
          }
          characters {
            id
            name {
              full
            }
            image {
              medium
            }
          }
        }
      }
      staffMedia(sort: [POPULARITY_DESC], perPage: 18) {
        edges {
          staffRole
          node {
            ${MEDIA_THUMB_FIELDS}
          }
        }
      }
    }
  }
`;

export const fetchCharacter = cache(async (id: number): Promise<Character | null> => {
  const validId = parseEntityId(id);
  if (validId === null) return null;
  return (await anilistFetch<{ Character: Character | null }>(CHARACTER_QUERY, { id: validId }))
    .Character;
});

export const fetchStaff = cache(async (id: number): Promise<Staff | null> => {
  const validId = parseEntityId(id);
  if (validId === null) return null;
  return (await anilistFetch<{ Staff: Staff | null }>(STAFF_QUERY, { id: validId })).Staff;
});

/**
 * Point AniList links inside description HTML to this app's own pages,
 * e.g. https://anilist.co/character/123/Fern → /character/123.
 */
export function localizeAniListLinks(html: string): string {
  return html.replace(
    /href=(["'])https?:\/\/anilist\.co\/(anime|manga|character|staff)\/([1-9]\d*)[^"']*\1/g,
    (_match, quote: string, kind: string, id: string) => {
      const path = kind === "anime" || kind === "manga" ? "media" : kind;
      return `href=${quote}/${path}/${id}${quote}`;
    },
  );
}
