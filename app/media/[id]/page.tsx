import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import MediaCard from "@/components/MediaCard";
import TrailerModal from "@/components/TrailerModal";
import BackButton from "@/components/BackButton";
import AiringCountdown from "@/components/AiringCountdown";
import MediaListAction from "@/components/MediaListAction";
import { notFound } from "next/navigation";
import {
  AniListError,
  fetchMediaDetail,
  localizeAniListLinks,
} from "@/lib/anilist";
import {
  characterHref,
  isValidEntityId,
  parseEntityId,
  parsePlausibleEntityId,
  staffHref,
} from "@/lib/entity-id";
import { toListMedia } from "@/lib/list-store";
import type { FuzzyDate, Media } from "@/lib/types";
import styles from "./detail.module.css";

interface DetailPageProps {
  params: Promise<{ id: string }>;
}

// Conservative 7-day ISR cache: anime/manga metadata is mostly static
export const revalidate = 604800;

/**
 * No title is prerendered at build time: AniList rate limits (as low as
 * 30 requests/min) make a cold build fail. `dynamicParams` remains `true`
 * (the default) because `false` would 404 every title when `generateStaticParams`
 * is empty; each title is rendered on its first visit and cached via ISR.
 */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

/**
 * Null for invalid or unknown ids (rendered as 404 before any upstream fetch).
 * Other failures are thrown so the error boundary shows them and no error page gets cached.
 */
async function loadMedia(rawId: string): Promise<Media | null> {
  const id = parsePlausibleEntityId("media", rawId);
  if (id === null) return null;
  try {
    return (await fetchMediaDetail(id)).Media;
  } catch (err) {
    if (err instanceof AniListError && err.status === 404) return null;
    throw err;
  }
}

export async function generateMetadata({
  params,
}: DetailPageProps): Promise<Metadata> {
  const { id } = await params;
  if (parseEntityId(id) === null) {
    return {
      title: "Media Not Found",
      robots: { index: false, follow: false },
    };
  }
  try {
    const media = await loadMedia(id);
    if (!media) {
      return {
        title: "Media Not Found",
        robots: { index: false, follow: false },
      };
    }
    const title = media.title.romaji || media.title.english || "Media Detail";
    const plainDesc = media.description
      ? media.description.replace(/<[^>]*>?/gm, "").slice(0, 160)
      : "Discover anime and manga on Manga & Anime.";
    const cover = media.coverImage.extraLarge ?? media.coverImage.large;
    return {
      title: `${title} | Manga & Anime`,
      description: plainDesc,
      openGraph: {
        title,
        description: plainDesc,
        ...(cover ? { images: [cover] } : {}),
      },
    };
  } catch {
    return { title: "Media Detail | Manga & Anime" };
  }
}

function formatDate(date: FuzzyDate): string {
  if (!date.year) return "—";
  const month = date.month ? String(date.month).padStart(2, "0") : "??";
  const day = date.day ? String(date.day).padStart(2, "0") : "??";
  return `${date.year}-${month}-${day}`;
}

function formatRelationLabel(type: string | null): string {
  if (!type) return "Related";
  return type.replace(/_/g, " ");
}

export default async function MediaDetailPage({ params }: DetailPageProps) {
  const { id } = await params;
  if (parseEntityId(id) === null) notFound();

  const media = await loadMedia(id);
  if (!media || !isValidEntityId(media.id)) notFound();

  const mainTitle =
    media.title.romaji ?? media.title.english ?? media.title.native ?? "Untitled";

  const recommendations = (media.recommendations?.nodes ?? [])
    .map((node) => node.mediaRecommendation)
    .filter((rec): rec is NonNullable<typeof rec> => Boolean(rec && isValidEntityId(rec.id)));

  const relatedEdges = (media.relations?.edges ?? [])
    .filter((edge) => Boolean(edge.node && isValidEntityId(edge.node.id)))
    .slice(0, 12);

  return (
    <main className={styles.page}>
      {/* Floating Back Button */}
      <div className={styles.backButtonWrap}>
        <BackButton label="Back" fallbackHref="/browse" />
      </div>

      {/* Cinematic Banner */}
      <div className={styles.bannerWrap}>
        {media.bannerImage ? (
          <Image
            src={media.bannerImage}
            alt=""
            fill
            priority
            sizes="100vw"
            className={styles.bannerImage}
          />
        ) : null}
        <div className={styles.bannerOverlay} />
      </div>

      <div className={styles.container}>
        <div className={styles.layout}>
          {/* Left Column: Cover, Trailer, Metadata & Links */}
          <aside className={styles.sidebar}>
            <div className={styles.coverWrap}>
              {media.coverImage.extraLarge ?? media.coverImage.large ? (
                <Image
                  src={
                    media.coverImage.extraLarge ??
                    media.coverImage.large ??
                    ""
                  }
                  alt={mainTitle}
                  fill
                  priority
                  sizes="(max-width: 768px) 260px, 280px"
                  className={styles.coverImage}
                />
              ) : null}

              {media.averageScore != null && (
                <div className={styles.scoreBadge}>
                  <span>★</span>
                  <span>{media.averageScore}%</span>
                </div>
              )}
            </div>

            {/* Trailer Modal Button */}
            <TrailerModal trailer={media.trailer} title={mainTitle} />

            {/* In-app AniList List Management */}
            <MediaListAction media={toListMedia(media)} />

            {/* Information Card */}
            <div className={styles.metaCard}>
              <span className={styles.metaTitle}>Information</span>

              <div className={styles.metaRow}>
                <span className={styles.metaLabel}>Type</span>
                <span className={styles.metaValue}>{media.type}</span>
              </div>

              {media.format && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Format</span>
                  <span className={styles.metaValue}>
                    {media.format.replace(/_/g, " ")}
                  </span>
                </div>
              )}

              {media.status && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Status</span>
                  <span className={styles.metaValue}>
                    {media.status.replace(/_/g, " ")}
                  </span>
                </div>
              )}

              {media.episodes != null && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Episodes</span>
                  <span className={styles.metaValue}>{media.episodes}</span>
                </div>
              )}

              {media.duration != null && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Duration</span>
                  <span className={styles.metaValue}>{media.duration} mins</span>
                </div>
              )}

              {media.chapters != null && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Chapters</span>
                  <span className={styles.metaValue}>{media.chapters}</span>
                </div>
              )}

              {media.volumes != null && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Volumes</span>
                  <span className={styles.metaValue}>{media.volumes}</span>
                </div>
              )}

              {media.season && media.seasonYear ? (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Season</span>
                  <span className={styles.metaValue}>
                    {media.season} {media.seasonYear}
                  </span>
                </div>
              ) : null}

              {media.startDate.year ? (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Aired</span>
                  <span className={styles.metaValue}>
                    {formatDate(media.startDate)}
                  </span>
                </div>
              ) : null}

              {media.studios?.nodes?.length ? (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Studio</span>
                  <span className={styles.metaValue}>
                    {media.studios.nodes.map((s) => s.name).join(", ")}
                  </span>
                </div>
              ) : null}

              {media.source && (
                <div className={styles.metaRow}>
                  <span className={styles.metaLabel}>Source</span>
                  <span className={styles.metaValue}>
                    {media.source.replace(/_/g, " ")}
                  </span>
                </div>
              )}
            </div>

            {/* External Links */}
            {media.externalLinks && media.externalLinks.length > 0 && (
              <div className={styles.linksCard}>
                <span className={styles.metaTitle}>Official Links</span>
                <div className={styles.linksList}>
                  {media.externalLinks.slice(0, 6).map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.extLink}
                    >
                      {link.site}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right Main Column: Titles, Status Alerts, Synopsis, Cast, Relations & Recommendations */}
          <div className={styles.mainCol}>
            <div className={styles.headerInfo}>
              <h1 className={styles.title}>{mainTitle}</h1>
              <div className={styles.subtitles}>
                {media.title.english && media.title.english !== mainTitle ? (
                  <span className={styles.englishTitle}>
                    {media.title.english}
                  </span>
                ) : null}
                {media.title.native ? (
                  <span className={styles.nativeTitle}>
                    {media.title.native}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Status & Next Airing Episode Banner */}
            <div className={styles.statusAlertGroup}>
              {media.nextAiringEpisode ? (
                <AiringCountdown
                  airingAt={media.nextAiringEpisode.airingAt}
                  episode={media.nextAiringEpisode.episode}
                />
              ) : media.status === "RELEASING" ? (
                <div className={styles.statusAlertReleasing}>
                  <span className={styles.greenDot} />
                  <span>Currently Releasing (Ongoing)</span>
                </div>
              ) : media.status === "FINISHED" ? (
                <div className={styles.statusAlertFinished}>
                  <span>✓ Completed</span>
                  {media.episodes ? <span> · {media.episodes} Episodes</span> : null}
                  {media.chapters ? <span> · {media.chapters} Chapters</span> : null}
                </div>
              ) : media.status === "NOT_YET_RELEASED" ? (
                <div className={styles.statusAlertUpcoming}>
                  <span>🗓 Upcoming Release</span>
                  {media.startDate?.year ? (
                    <span> · Expected {formatDate(media.startDate)}</span>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Genres */}
            {media.genres.length > 0 && (
              <div className={styles.genres}>
                {media.genres.map((g) => (
                  <Link
                    key={g}
                    href={`/browse?genre=${encodeURIComponent(g)}`}
                    prefetch={false}
                    className={styles.genreTag}
                  >
                    {g}
                  </Link>
                ))}
              </div>
            )}

            {/* Synopsis */}
            {media.description && (
              <section className={styles.synopsisSection}>
                <h2 className={styles.sectionTitle}>Synopsis</h2>
                <div
                  className={styles.description}
                  dangerouslySetInnerHTML={{ __html: localizeAniListLinks(media.description) }}
                />
              </section>
            )}

            {/* Characters & Voice Actors */}
            {media.characters?.edges?.length ? (
              <section className={styles.charSection}>
                <h2 className={styles.sectionTitle}>Characters & Cast</h2>
                <div className={styles.charGrid}>
                  {media.characters.edges.map((edge) => {
                    if (!edge.node) return null;
                    const char = edge.node;
                    const charUrl = characterHref(char.id);
                    if (!charUrl) return null;
                    const va = edge.voiceActors?.[0];
                    const vaUrl = va ? staffHref(va.id) : null;

                    return (
                      <div key={char.id} className={styles.charCard}>
                        {/* Character info */}
                        <Link href={charUrl} prefetch={false} className={styles.charSide}>
                          {char.image?.large ? (
                            <Image
                              src={char.image.large}
                              alt={char.name?.full ?? "Character"}
                              width={58}
                              height={72}
                              className={styles.charThumb}
                            />
                          ) : null}
                          <div className={styles.charTexts}>
                            <p className={styles.charName}>
                              {char.name?.full ?? "Unknown"}
                            </p>
                            <p className={styles.charRole}>
                              {edge.role?.toLowerCase() ?? "Character"}
                            </p>
                          </div>
                        </Link>

                        {/* Japanese Voice Actor info if available */}
                        {va && vaUrl ? (
                          <Link href={vaUrl} prefetch={false} className={styles.vaSide}>
                            <div className={styles.vaTexts}>
                              <p className={styles.vaName}>
                                {va.name?.full ?? "Voice Actor"}
                              </p>
                              <p className={styles.vaRole}>Japanese</p>
                            </div>
                            {va.image?.medium ? (
                              <Image
                                src={va.image.medium}
                                alt={va.name?.full ?? "Voice Actor"}
                                width={58}
                                height={72}
                                className={styles.charThumb}
                              />
                            ) : null}
                          </Link>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Related Media */}
            {relatedEdges.length > 0 ? (
              <section className={styles.relationsSection}>
                <h2 className={styles.sectionTitle}>Related Media</h2>
                <div className={styles.relationGrid}>
                  {relatedEdges.map((edge, i) =>
                    edge.node ? (
                      <div
                        key={`${edge.node.id}-${i}`}
                        className={styles.relationCardWrap}
                      >
                        <span className={styles.relationBadge}>
                          {formatRelationLabel(edge.relationType)}
                        </span>
                        <MediaCard media={edge.node} />
                      </div>
                    ) : null,
                  )}
                </div>
              </section>
            ) : null}

            {/* Recommendations */}
            {recommendations.length > 0 && (
              <section className={styles.recsSection}>
                <h2 className={styles.sectionTitle}>You Might Also Like</h2>
                <div className={styles.recsGrid}>
                  {recommendations.map((rec) =>
                    rec ? <MediaCard key={rec.id} media={rec} /> : null,
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
