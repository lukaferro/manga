"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import MediaCard from "@/components/MediaCard";
import LoadingGrid from "@/components/browse/LoadingGrid";
import { fetchBrowsePage } from "@/lib/anilist-client";
import { isValidEntityId } from "@/lib/entity-id";
import type { MediaCardData } from "@/lib/types";
import styles from "@/app/browse/browse.module.css";

interface InfiniteGridProps {
  /** Filter query string without page, e.g. "type=ANIME&genre=Drama" */
  query: string;
  startPage: number;
}

/**
 * Fetches browse results directly from AniList on the client; further pages
 * load when the sentinel scrolls into view or the button is clicked.
 */
export default function InfiniteGrid({ query, startPage }: InfiniteGridProps) {
  const [media, setMedia] = useState<MediaCardData[] | null>(null);
  const [page, setPage] = useState(startPage);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchBrowsePage(query, startPage, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setMedia(data.media.filter((m) => isValidEntityId(m?.id)));
        setPage(startPage);
        setHasNextPage(data.hasNextPage);
        setError(false);
      })
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        setError(true);
      });

    return () => {
      controller.abort();
    };
  }, [query, startPage, retryToken]);

  const loadMore = useCallback(async () => {
    if (media === null || inFlight.current || !hasNextPage) return;
    inFlight.current = true;
    setLoading(true);
    setError(false);
    try {
      const next = page + 1;
      const data = await fetchBrowsePage(query, next);
      setMedia((prev) => {
        if (!prev) return data.media.filter((m) => isValidEntityId(m?.id));
        // AniList pagination can shift between requests; never render duplicates or invalid IDs
        const seen = new Set(prev.map((m) => m.id));
        return [...prev, ...data.media.filter((m) => isValidEntityId(m?.id) && !seen.has(m.id))];
      });
      setPage(next);
      setHasNextPage(data.hasNextPage);
    } catch {
      setError(true);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [media, hasNextPage, page, query]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || media === null || !hasNextPage || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, media, hasNextPage, error]);

  if (media === null && error) {
    return (
      <div className={styles.errorState}>
        <p>Something went wrong while fetching the data.</p>
        <p className={styles.emptySubtitle}>
          Please try adjusting your filters or refresh the page.
        </p>
        <button
          type="button"
          className={styles.button}
          style={{ marginTop: "1rem" }}
          onClick={() => {
            setError(false);
            setRetryToken((t) => t + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  if (media === null) {
    return <LoadingGrid />;
  }

  if (media.length === 0) {
    return (
      <div className={styles.emptyState}>
        <p className={styles.emptyTitle}>No results found</p>
        <p className={styles.emptySubtitle}>Try a different search or fewer filters.</p>
      </div>
    );
  }

  const nextHref = `/browse?${query}${query ? "&" : ""}page=${page + 1}`;

  return (
    <>
      <div className={styles.grid}>
        {media.map((m) => (
          <MediaCard key={m.id} media={m} />
        ))}
      </div>

      <div ref={sentinelRef} className={styles.pagination} aria-live="polite">
        {error ? (
          <>
            <span className={styles.pageInfo}>Couldn&apos;t load more results.</span>
            <button type="button" className={styles.button} onClick={loadMore}>
              Try again
            </button>
          </>
        ) : hasNextPage ? (
          <a
            href={nextHref}
            rel="nofollow"
            className={styles.button}
            aria-disabled={loading}
            onClick={(e) => {
              e.preventDefault();
              loadMore();
            }}
          >
            {loading ? "Loading…" : "Load more"}
          </a>
        ) : (
          <span className={styles.pageInfo}>You&apos;ve reached the end</span>
        )}
      </div>
    </>
  );
}
