"use client";

import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Suspense, useEffect, useRef } from "react";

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
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return (
    <form className="nav-search" action="/" method="get" role="search">
      <Search size={14} aria-hidden="true" />
      <span className="sr-only">Search systems, stacks, or builders</span>
      <input ref={input} aria-label="Search systems" onChange={event => window.dispatchEvent(new CustomEvent("feed-search", {detail:event.target.value}))} key={query} type="search" name="q" defaultValue={query}
        placeholder="Search systems, stacks, or builders..." maxLength={100} autoComplete="off" />
      <kbd>⌘K</kbd>
    </form>
  );
}
