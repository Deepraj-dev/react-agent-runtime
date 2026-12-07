import type { ReactNode } from "react";
import { DocsNavigation, MobileDocsNavigation } from "./navigation";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="shell docs-layout">
      <aside className="docs-sidebar">
        <div className="desktop-doc-nav">
          <DocsNavigation />
        </div>
        <MobileDocsNavigation />
      </aside>
      {children}
    </div>
  );
}
