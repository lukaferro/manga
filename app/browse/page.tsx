import type { Metadata } from "next";
import { Suspense } from "react";
import FilterBar from "@/components/FilterBar";
import BrowseResults from "@/components/browse/BrowseResults";
import LoadingGrid from "@/components/browse/LoadingGrid";
import { GENRES } from "@/lib/browse-filters";
import styles from "./browse.module.css";

export const metadata: Metadata = {
  title: "Browse | Manga & Anime",
  alternates: { canonical: "/browse" },
};

export default function BrowsePage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Browse</h1>
      <Suspense fallback={<div className={styles.skeletonFilterBar} />}>
        <FilterBar genres={GENRES} />
      </Suspense>

      <Suspense fallback={<LoadingGrid />}>
        <BrowseResults />
      </Suspense>
    </main>
  );
}
