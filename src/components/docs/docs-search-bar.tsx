"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, FileText, FileArchive, X } from "lucide-react";

interface SearchResult {
  id: string;
  title: string;
  type: string;
  sectionTitle: string | null;
  snippet: string | null;
}

interface DocsSearchBarProps {
  projectKey: string;
}

export function DocsSearchBar({ projectKey }: DocsSearchBarProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // An empty query shows nothing (derived at render), so there is nothing to fetch.
    if (!query.trim()) return;
    let stale = false;
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/docs/${projectKey}/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok && !stale) {
          const data = await res.json() as { results: SearchResult[] };
          if (stale) return;
          setResults(data.results);
          setOpen(true);
        }
      } finally {
        if (!stale) setLoading(false);
      }
    }, 250);
    return () => {
      // A newer query supersedes this one: drop its response if it arrives late.
      stale = true;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, projectKey]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function handleSelect(pageId: string) {
    setQuery("");
    setOpen(false);
    router.push(`/projects/${projectKey}/docs/${pageId}`);
  }

  function handleClear() {
    setQuery("");
    setResults([]);
    setOpen(false);
    inputRef.current?.focus();
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-sm">
      <div className="relative flex items-center">
        <Search className="absolute left-3 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="Search docs…"
          aria-label="Search docs"
          className="w-full pl-9 pr-8 py-2 text-sm bg-surface-raised border border-border-soft rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-colors"
        />
        {query && (
          <button
            onClick={handleClear}
            className="absolute right-2.5 text-muted-foreground/70 hover:text-foreground"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim() && (
        <div className="absolute top-full mt-1 left-0 right-0 z-50 bg-surface border border-border-soft rounded-lg shadow-lg overflow-hidden">
          {loading && (
            <div className="px-4 py-3 text-sm text-muted-foreground/70">Searching…</div>
          )}
          {!loading && results.length === 0 && query.trim() && (
            <div className="px-4 py-3 text-sm text-muted-foreground/70">No results for &ldquo;{query}&rdquo;</div>
          )}
          {!loading && results.length > 0 && (
            <ul>
              {results.map((result) => (
                <li key={result.id}>
                  <button
                    onClick={() => handleSelect(result.id)}
                    className="w-full flex items-start gap-3 px-4 py-2.5 hover:bg-surface-active transition-colors text-left"
                  >
                    {result.type === "DOCUMENT" ? (
                      <FileArchive className="w-4 h-4 text-muted-foreground/70 flex-shrink-0 mt-0.5" />
                    ) : (
                      <FileText className="w-4 h-4 text-muted-foreground/70 flex-shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">
                        {result.title}
                      </p>
                      {result.sectionTitle && (
                        <p className="text-xs text-muted-foreground/70 truncate">{result.sectionTitle}</p>
                      )}
                      {result.snippet && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                          {result.snippet}
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
