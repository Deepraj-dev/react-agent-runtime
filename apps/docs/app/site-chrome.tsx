"use client";

import {
  ArrowDownRight,
  ExternalLink,
  GitFork,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import runtimeMark from "./icon.png";
import { navigation, repository, sitePath } from "./site-data";

export interface SearchEntry {
  readonly href: string;
  readonly title: string;
  readonly category: string;
  readonly text: string;
}

const featured: readonly SearchEntry[] = [
  {
    href: "/docs/quickstart",
    title: "Quickstart",
    category: "Start here",
    text: "Install and run your first agent",
  },
  {
    href: "/docs/react",
    title: "React bindings",
    category: "Build with the runtime",
    text: "Provider, hooks, and selectors",
  },
  {
    href: "/docs/approvals",
    title: "Human approvals",
    category: "Build with the runtime",
    text: "Review tool executions",
  },
  {
    href: "/playground",
    title: "Playground",
    category: "Examples",
    text: "Try the runtime without an API key",
  },
];

function searchDocs(entries: readonly SearchEntry[], query: string) {
  const terms = query.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (!terms.length) return featured;
  return entries
    .flatMap((entry) => {
      const title = entry.title.toLowerCase();
      const body = `${entry.category} ${entry.text}`.toLowerCase();
      if (!terms.every((term) => title.includes(term) || body.includes(term)))
        return [];
      const score = terms.reduce(
        (weight, term) => weight + (title.includes(term) ? 6 : 1),
        0,
      );
      return [{ entry, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 9)
    .map(({ entry }) => entry);
}

function DocsSearch() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(false);
  const [entries, setEntries] = useState<readonly SearchEntry[]>(featured);
  const [indexStatus, setIndexStatus] = useState<
    "idle" | "loading" | "ready" | "failed"
  >("idle");
  const [query, setQuery] = useState("");
  const router = useRouter();
  const results = searchDocs(entries, query);

  const openSearch = useCallback(() => {
    const current = dialog.current;
    if (current && !current.open) current.showModal();
    input.current?.focus();
    if (request.current) return;
    request.current = true;
    setIndexStatus("loading");
    void fetch(sitePath("/docs/search-index.json"))
      .then((response) => {
        if (!response.ok) throw new Error("Search unavailable");
        return response.json() as Promise<SearchEntry[]>;
      })
      .then((pages) => {
        setEntries([...pages, featured[3]!]);
        setIndexStatus("ready");
      })
      .catch(() => {
        request.current = false;
        setIndexStatus("failed");
      });
  }, []);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.altKey
      ) {
        event.preventDefault();
        openSearch();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [openSearch]);

  return (
    <>
      <button
        className="search-trigger"
        type="button"
        aria-label="Search docs"
        onClick={openSearch}
      >
        <Search size={16} aria-hidden="true" />
        <span>Search docs</span>
        <kbd>⌘ K</kbd>
      </button>
      <dialog
        className="search-dialog"
        ref={dialog}
        aria-labelledby="search-title"
        onClose={() => setQuery("")}
      >
        <header>
          <h2 id="search-title">Search documentation</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Close search"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </header>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (results[0] && query.trim() && indexStatus !== "loading") {
              dialog.current?.close();
              router.push(results[0].href);
            }
          }}
        >
          <label className="search-field">
            <Search size={19} aria-hidden="true" />
            <input
              ref={input}
              type="search"
              aria-label="Search documentation"
              placeholder="Try streaming, approvals, citations…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </form>
        <div className="search-results" aria-live="polite">
          {results.length ? (
            results.map(({ href, title, category }) => (
              <Link
                href={href}
                key={href}
                onClick={() => dialog.current?.close()}
              >
                <span>
                  <strong>{title}</strong>
                  <small>{category}</small>
                </span>
                <ArrowDownRight size={17} aria-hidden="true" />
              </Link>
            ))
          ) : (
            <p>
              {indexStatus === "loading"
                ? "Loading the search index…"
                : "No matching documentation."}
            </p>
          )}
          {indexStatus === "failed" && (
            <p>
              The full index could not load.{" "}
              <button className="text-link" type="button" onClick={openSearch}>
                Retry
              </button>
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      className="icon-button theme-toggle"
      type="button"
      aria-label="Toggle color theme"
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
    >
      <Sun size={18} className="theme-sun" aria-hidden="true" />
      <Moon size={18} className="theme-moon" aria-hidden="true" />
    </button>
  );
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link className="brand" href="/" aria-label="React Agent Runtime home">
      <Image
        src={runtimeMark}
        alt=""
        width={36}
        height={36}
        unoptimized
        className="runtime-mark"
      />
      <span>{compact ? "Agent Runtime" : "React Agent Runtime"}</span>
    </Link>
  );
}

export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  return (
    <ThemeProvider
      attribute="data-theme"
      defaultTheme="dark"
      disableTransitionOnChange
    >
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <div className="shell site-header-inner">
          <Brand />
          <nav aria-label="Main navigation">
            {navigation.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={
                  pathname === href || pathname.startsWith(`${href}/`)
                    ? "page"
                    : undefined
                }
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="site-actions">
            <DocsSearch />
            <ThemeToggle />
            <a
              className="icon-button header-github"
              href={repository}
              aria-label="View GitHub repository"
            >
              <GitFork size={18} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="shell footer-inner">
          <div>
            <Brand compact />
            <p>Open-source infrastructure for agentic React apps.</p>
          </div>
          <nav aria-label="Footer navigation">
            <Link href="/docs">Documentation</Link>
            <Link href="/playground">Playground</Link>
            <a href={repository}>
              GitHub <ExternalLink size={13} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </footer>
    </ThemeProvider>
  );
}
