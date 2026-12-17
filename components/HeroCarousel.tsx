"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { mediaHref } from "@/lib/entity-id";
import styles from "./HeroCarousel.module.css";

export interface HeroItem {
  id: number;
  title: string;
  image: string | null;
  description: string;
  genres: string[];
  averageScore: number | null;
}

interface HeroCarouselProps {
  items: HeroItem[];
}

const AUTOPLAY_MS = 6000;

export default function HeroCarousel({ items }: HeroCarouselProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || items.length <= 1) return;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) return;

    const id = setInterval(() => {
      setIndex((i) => (i + 1) % items.length);
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [paused, items.length]);

  function goTo(next: number) {
    setIndex(((next % items.length) + items.length) % items.length);
  }

  if (items.length === 0) return null;

  return (
    <section
      className={styles.hero}
      aria-roledescription="carousel"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {items.map((media, i) => {
        const active = i === index;
        const href = mediaHref(media?.id);

        return (
          <article
            key={media.id}
            className={`${styles.slide} ${active ? styles.active : ""}`}
            aria-hidden={!active}
          >
            {media.image ? (
              <Image
                src={media.image}
                alt=""
                fill
                priority={active && i === 0}
                sizes="100vw"
                className={styles.bg}
              />
            ) : null}
            <div className={styles.overlay} />
            <div className={styles.content}>
              <h1 className={styles.title} title={media.title}>
                {media.title}
              </h1>
              <div className={styles.meta}>
                {media.averageScore != null ? (
                  <span className={styles.score}>{media.averageScore}</span>
                ) : null}
                {media.genres.map((g) => (
                  <span key={g} className={styles.genre}>
                    {g}
                  </span>
                ))}
              </div>
              {media.description ? (
                <p className={styles.desc}>{media.description}</p>
              ) : null}
              {href ? (
                <Link href={href} prefetch={false} className={styles.button}>
                  Details
                </Link>
              ) : null}
            </div>
          </article>
        );
      })}

      {items.length > 1 ? (
        <>
          <button
            type="button"
            className={`${styles.arrow} ${styles.prev}`}
            onClick={() => goTo(index - 1)}
            aria-label="Previous"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
              <path
                d="M15 6l-6 6 6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            className={`${styles.arrow} ${styles.next}`}
            onClick={() => goTo(index + 1)}
            aria-label="Next"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
              <path
                d="M9 6l6 6-6 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className={styles.dots}>
            {items.map((media, i) => (
              <button
                key={media.id}
                type="button"
                className={`${styles.dot} ${i === index ? styles.dotActive : ""}`}
                onClick={() => goTo(i)}
                aria-label={`Go to slide ${i + 1}`}
                aria-current={i === index}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
