"use client";

import { ChevronDown, PanelLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { docGroups } from "./catalog";

export function DocsNavigation() {
  const pathname = usePathname().replace(/\/$/, "");
  return (
    <nav aria-label="Documentation">
      {docGroups.map(({ label, pages }) => (
        <div key={label}>
          <h2>{label}</h2>
          {pages.map(({ slug, title }) => (
            <Link
              key={slug}
              href={`/docs/${slug}`}
              aria-current={
                pathname === `/docs/${slug}` ||
                (pathname === "/docs" && slug === "quickstart")
                  ? "page"
                  : undefined
              }
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.currentTarget.closest("details")?.removeAttribute("open");
              }}
            >
              {title}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function MobileDocsNavigation() {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      const details = menu.current;
      if (
        details?.open &&
        event.target instanceof Node &&
        !details.contains(event.target)
      ) {
        details.open = false;
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <details
      className="mobile-doc-nav"
      ref={menu}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.stopPropagation();
          event.currentTarget.open = false;
          trigger.current?.focus();
        }
      }}
    >
      <summary ref={trigger}>
        <PanelLeft size={17} aria-hidden="true" />
        <span>Documentation menu</span>
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      <DocsNavigation />
    </details>
  );
}
