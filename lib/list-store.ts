import { parseEntityId } from "./entity-id";
import type {
  ListItem,
  ListMedia,
  Media,
  MediaListEntry,
  MediaListStatus,
  MediaType,
} from "./types";

export interface SaveEntryInput {
  mediaId: number;
  status: MediaListStatus;
  /** 0-100, 0 or null means "not rated" */
  score?: number | null;
  progress?: number | null;
  /** Media snapshot, required by stores that keep data locally */
  media?: ListMedia;
}

/**
 * Common interface for list persistence, so UI components work the same
 * with an AniList account or with local guest storage.
 */
export interface ListStore {
  kind: "anilist" | "local";
  getEntry(mediaId: number): Promise<MediaListEntry | null>;
  getCollection(type: MediaType): Promise<ListItem[]>;
  save(input: SaveEntryInput): Promise<MediaListEntry>;
  remove(entry: MediaListEntry): Promise<void>;
}

async function readJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

const COLLECTION_CACHE_TTL_MS = 5 * 60 * 1000;
const ENTRY_CACHE_TTL_MS = 5 * 60 * 1000;
const collectionCache = new Map<MediaType, { at: number; promise: Promise<ListItem[]> }>();
const entryCache = new Map<number, { at: number; promise: Promise<MediaListEntry | null> }>();

export const anilistStore: ListStore = {
  kind: "anilist",

  async getEntry(mediaId) {
    const validId = parseEntityId(mediaId);
    if (validId === null) return null;

    const cached = entryCache.get(validId);
    if (cached && Date.now() - cached.at < ENTRY_CACHE_TTL_MS) {
      return cached.promise;
    }

    const promise = fetch(`/api/media-list?mediaId=${validId}`, { cache: "no-store" })
      .then((res) => readJson<{ entry: MediaListEntry | null }>(res))
      .then((data) => data.entry)
      .catch((err) => {
        entryCache.delete(validId);
        throw err;
      });

    entryCache.set(validId, { at: Date.now(), promise });
    return promise;
  },

  async getCollection(type) {
    const cached = collectionCache.get(type);
    if (cached && Date.now() - cached.at < COLLECTION_CACHE_TTL_MS) {
      return cached.promise;
    }

    const promise = fetch(`/api/media-list/collection?type=${type}`, {
      cache: "no-store",
    })
      .then((res) => readJson<{ items: ListItem[] }>(res))
      .then((data) => {
        const now = Date.now();
        for (const item of data.items) {
          const { media: _media, ...entry } = item;
          void _media;
          entryCache.set(item.mediaId, { at: now, promise: Promise.resolve(entry) });
        }
        return data.items;
      })
      .catch((err) => {
        collectionCache.delete(type);
        throw err;
      });

    collectionCache.set(type, { at: Date.now(), promise });
    return promise;
  },

  async save({ mediaId, status, score, progress }) {
    const res = await fetch("/api/media-list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mediaId, status, score: score ?? 0, progress }),
    });
    const data = await readJson<{ entry: MediaListEntry }>(res);
    collectionCache.clear();
    entryCache.set(mediaId, { at: Date.now(), promise: Promise.resolve(data.entry) });
    return data.entry;
  },

  async remove(entry) {
    const res = await fetch("/api/media-list", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: entry.id }),
    });
    await readJson(res);
    collectionCache.clear();
    entryCache.set(entry.mediaId, { at: Date.now(), promise: Promise.resolve(null) });
  },
};

/* ---------------------------------------------------------------
   Change events: keep every mounted list view in sync after a save
   --------------------------------------------------------------- */

export type ListChange =
  | { kind: "save"; entry: MediaListEntry; media?: ListMedia }
  | { kind: "remove"; mediaId: number };

const CHANGE_EVENT = "medialist:change";

export function emitListChange(change: ListChange) {
  window.dispatchEvent(new CustomEvent<ListChange>(CHANGE_EVENT, { detail: change }));
}

export function onListChange(handler: (change: ListChange) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<ListChange>).detail);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

/* --------------------------------------------------------------- */

export function toListMedia(media: Media): ListMedia {
  return {
    id: media.id,
    type: media.type,
    title: media.title,
    coverImage: {
      large: media.coverImage.large,
      medium: media.coverImage.medium,
      color: media.coverImage.color,
    },
    format: media.format,
    status: media.status,
    episodes: media.episodes,
    chapters: media.chapters,
    duration: media.duration,
    genres: media.genres,
    averageScore: media.averageScore,
    seasonYear: media.seasonYear,
    nextAiringEpisode: media.nextAiringEpisode
      ? {
          episode: media.nextAiringEpisode.episode,
          airingAt: media.nextAiringEpisode.airingAt,
        }
      : null,
  };
}

export function maxProgress(media: Pick<ListMedia, "type" | "episodes" | "chapters">) {
  return media.type === "ANIME" ? media.episodes : media.chapters;
}

/**
 * Status after changing progress: reaching the total marks the entry
 * completed, starting a planned entry marks it current.
 */
export function statusForProgress(
  current: MediaListStatus,
  progress: number,
  max: number | null | undefined,
): MediaListStatus {
  if (max && progress >= max) return "COMPLETED";
  if (current === "PLANNING" && progress > 0) return "CURRENT";
  return current;
}

export function listItemTitle(media: Pick<ListMedia, "title">): string {
  return media.title.romaji || media.title.english || media.title.native || "Untitled";
}
