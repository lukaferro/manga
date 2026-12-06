import { parseBrowseParams, toMediaListParams } from "./browse-filters";
import { isValidEntityId } from "./entity-id";
import type { MediaCardData, MediaType } from "./types";

const ANILIST_URL = "https://graphql.anilist.co";
const MAX_RATE_LIMIT_RETRIES = 2;
const MAX_RETRY_DELAY_SECONDS = 5;

export class AniListClientError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AniListClientError";
    this.status = status;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function request<T>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const send = () =>
    fetch(ANILIST_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal,
    });

  let res = await send();

  for (let attempt = 0; res.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES; attempt++) {
    const retryAfter = Number(res.headers.get("Retry-After")) || 2;
    await sleep(Math.min(retryAfter, MAX_RETRY_DELAY_SECONDS) * 1000, signal);
    res = await send();
  }

  const json = await res.json().catch(() => null);

  if (!res.ok || !json?.data) {
    const message = json?.errors?.[0]?.message ?? `AniList error ${res.status}`;
    throw new AniListClientError(message, res.ok ? 500 : res.status);
  }

  return json.data as T;
}

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, maxSize: number) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

/* ------------------------------------------------------------------ */
/* Browse                                                              */
/* ------------------------------------------------------------------ */

const BROWSE_QUERY = `
  query (
    $page: Int
    $perPage: Int
    $search: String
    $type: MediaType
    $genre: [String]
    $season: MediaSeason
    $seasonYear: Int
    $format: [MediaFormat]
    $status: MediaStatus
    $sort: [MediaSort]
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo {
        hasNextPage
      }
      media(
        search: $search
        type: $type
        genre_in: $genre
        season: $season
        seasonYear: $seasonYear
        format_in: $format
        status: $status
        sort: $sort
        isAdult: false
      ) {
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
`;

export interface BrowsePageResult {
  media: MediaCardData[];
  hasNextPage: boolean;
}

const BROWSE_CACHE_MAX = 40;
const browseCache = new Map<string, BrowsePageResult>();

export async function fetchBrowsePage(
  query: string,
  page: number,
  signal?: AbortSignal,
): Promise<BrowsePageResult> {
  const cacheKey = `${query}|${page}`;
  const cached = browseCache.get(cacheKey);
  if (cached) return cached;

  const searchParams = new URLSearchParams(query);
  const { filters } = parseBrowseParams((key) => searchParams.get(key));
  const params = toMediaListParams(filters, page);

  const variables = {
    page: params.page ?? 1,
    perPage: params.perPage ?? 24,
    search: params.search || undefined,
    type: params.type,
    genre: params.genre ? [params.genre] : undefined,
    season: params.season,
    seasonYear: params.seasonYear,
    format: params.format ? [params.format] : undefined,
    status: params.status,
    sort: params.sort ? [params.sort] : ["POPULARITY_DESC"],
  };

  const data = await request<{
    Page: {
      pageInfo: { hasNextPage: boolean };
      media: MediaCardData[];
    };
  }>(BROWSE_QUERY, variables, signal);

  const result: BrowsePageResult = {
    media: (data.Page?.media ?? []).filter((m) => isValidEntityId(m?.id)),
    hasNextPage: Boolean(data.Page?.pageInfo?.hasNextPage),
  };

  setBoundedCache(browseCache, cacheKey, result, BROWSE_CACHE_MAX);
  return result;
}

/* ------------------------------------------------------------------ */
/* Quick search                                                        */
/* ------------------------------------------------------------------ */

export interface QuickSearchMedia {
  id: number;
  type: MediaType;
  format: string | null;
  title: { romaji: string | null; english: string | null; native: string | null };
  coverImage: { medium: string | null; color: string | null };
  startDate: { year: number | null };
  averageScore: number | null;
}

export interface QuickSearchPerson {
  id: number;
  name: { full: string | null; native: string | null };
  image: { medium: string | null } | null;
  primaryOccupations?: string[] | null;
}

export interface QuickSearchResults {
  media: QuickSearchMedia[];
  characters: QuickSearchPerson[];
  staff: QuickSearchPerson[];
}

const QUICK_SEARCH_QUERY = `
  query ($search: String) {
    media: Page(perPage: 8) {
      media(search: $search, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
        id
        type
        format
        title {
          romaji
          english
          native
        }
        coverImage {
          medium
          color
        }
        startDate {
          year
        }
        averageScore
      }
    }
    characters: Page(perPage: 3) {
      characters(search: $search, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
        id
        name {
          full
          native
        }
        image {
          medium
        }
      }
    }
    staff: Page(perPage: 3) {
      staff(search: $search, sort: [SEARCH_MATCH, FAVOURITES_DESC]) {
        id
        name {
          full
          native
        }
        image {
          medium
        }
        primaryOccupations
      }
    }
  }
`;

const QUICK_SEARCH_CACHE_MAX = 50;
const quickSearchCache = new Map<string, QuickSearchResults>();

export async function fetchQuickSearch(
  search: string,
  signal?: AbortSignal,
): Promise<QuickSearchResults> {
  const term = search.trim().slice(0, 100);
  const cacheKey = term.toLowerCase();
  const cached = quickSearchCache.get(cacheKey);
  if (cached) return cached;

  const data = await request<{
    media: { media: QuickSearchMedia[] };
    characters: { characters: QuickSearchPerson[] };
    staff: { staff: QuickSearchPerson[] };
  }>(QUICK_SEARCH_QUERY, { search: term }, signal);

  const result: QuickSearchResults = {
    media: (data.media?.media ?? []).filter((m) => isValidEntityId(m?.id)),
    characters: (data.characters?.characters ?? []).filter((c) => isValidEntityId(c?.id)),
    staff: (data.staff?.staff ?? []).filter((p) => isValidEntityId(p?.id)),
  };

  setBoundedCache(quickSearchCache, cacheKey, result, QUICK_SEARCH_CACHE_MAX);
  return result;
}
