"use client";

import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Suspense } from "react";

export default function GlobalSearch() {
  return (
    <Suspense fallback={<SearchForm query="" />}>
      <SearchWithQuery />
    </Suspense>
  );
}

function SearchWithQuery() {
  const query = useSearchParams().get("q") ?? "";
  return <SearchForm query={query} />;
}

function SearchForm({ query }: { query: string }) {
  return (
    <form className="nav-search" action="/" method="get" role="search">
      <Search size={14} aria-hidden="true" />
      <span className="sr-only">Search systems, stacks, or builders</span>
      <input key={query} type="search" name="q" defaultValue={query}
        placeholder="Search systems, stacks, or builders..." maxLength={100} autoComplete="off" />
    </form>
  );
}
