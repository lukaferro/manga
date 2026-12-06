import type { Metadata } from "next";
import Link from "next/link";
import HeroCarousel, { type HeroItem } from "@/components/HeroCarousel";
import MediaCard, { mediaTitle } from "@/components/MediaCard";
import { fetchHomeSections, getCurrentSeason, type HomeMedia } from "@/lib/anilist";
import { plainText } from "@/lib/text";
import type { MediaCardData } from "@/lib/types";
import styles from "./home.module.css";

export const metadata: Metadata = {
  title: "Home | Manga & Anime",
};

// Regenerate at most every 6 hours to conserve Vercel ISR writes
export const revalidate = 21600;

interface SectionProps {
  title: string;
  media: MediaCardData[];
  href: string;
}

function browseHref(params: Record<string, string>): string {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) url.set(key, value);
  }
  return `/browse?${url.toString()}`;
}

function toHeroItem(media: HomeMedia): HeroItem {
  return {
    id: media.id,
    title: mediaTitle(media),
    image: media.bannerImage ?? media.coverImage.extraLarge ?? media.coverImage.large ?? null,
    description: plainText(media.description, 300),
    genres: (media.genres ?? []).slice(0, 3),
    averageScore: media.averageScore,
  };
}

function Row({ title, media, href }: SectionProps) {
  return (
    <section className={styles.rowSection}>
      <Link href={href} prefetch={false} className={styles.headingLink}>
        <h2 className={styles.heading}>{title}</h2>
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          aria-hidden="true"
          className={styles.headingArrow}
        >
          <path
            d="M5 12h14M13 6l6 6-6 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>
      <div className={styles.row}>
        {media.map((m) => (
          <MediaCard key={m.id} media={m} />
        ))}
      </div>
    </section>
  );
}

export default async function HomePage() {
  // Errors propagate to app/error.tsx; with ISR the last good version keeps
  // being served instead of caching an error page
  const sections = await fetchHomeSections();

  const season = getCurrentSeason();
  const year = new Date().getFullYear();

  const featured: HeroItem[] = [
    sections.anime.trending[0],
    sections.manga.trending[0],
    sections.anime.trending[1],
    sections.manga.trending[1],
    sections.anime.trending[2],
  ]
    .filter((m): m is HomeMedia => Boolean(m))
    .map(toHeroItem);

  return (
    <main className="flex flex-1 flex-col">
      <HeroCarousel items={featured} />
      <Row
        title="Anime · Trending"
        media={sections.anime.trending}
        href={browseHref({ type: "ANIME", sort: "TRENDING_DESC" })}
      />
      <Row
        title="Anime · Popular This Season"
        media={sections.anime.season}
        href={browseHref({
          type: "ANIME",
          sort: "POPULARITY_DESC",
          season,
          year: String(year),
        })}
      />
      <Row
        title="Anime · Top Rated"
        media={sections.anime.top}
        href={browseHref({ type: "ANIME", sort: "SCORE_DESC" })}
      />
      <Row
        title="Manga · Trending"
        media={sections.manga.trending}
        href={browseHref({ type: "MANGA", sort: "TRENDING_DESC" })}
      />
      <Row
        title="Manga · Popular"
        media={sections.manga.popular}
        href={browseHref({ type: "MANGA", sort: "POPULARITY_DESC" })}
      />
      <Row
        title="Manga · Top Rated"
        media={sections.manga.top}
        href={browseHref({ type: "MANGA", sort: "SCORE_DESC" })}
      />
    </main>
  );
}
