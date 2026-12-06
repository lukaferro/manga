"use client";

import { useSearchParams } from "next/navigation";
import InfiniteGrid from "@/components/browse/InfiniteGrid";
import { filtersToQuery, parseBrowseParams } from "@/lib/browse-filters";

export default function BrowseResults() {
  const searchParams = useSearchParams();
  const { filters, page } = parseBrowseParams((key) => searchParams.get(key));
  const query = filtersToQuery(filters);

  return <InfiniteGrid key={`${query}|${page}`} query={query} startPage={page} />;
}
