"use client";

import { ArrowRight, Blocks, Cpu, Database } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const levels = [
  {
    title: "React interface",
    icon: Blocks,
    detail:
      "React components consume fine-grained run state and render text, structured UI, and approval controls.",
    href: "/docs/react",
  },
  {
    title: "Agent runtime",
    icon: Cpu,
    detail:
      "The runtime coordinates lifecycle events, tools, and workflows while handling cancellation and checkpoints.",
    href: "/docs/runtime",
  },
  {
    title: "Adapters",
    icon: Database,
    detail:
      "Provider, retrieval, and protocol adapters translate external systems into the runtime’s typed contracts.",
    href: "/docs/providers",
  },
] as const;

export function ArchitectureExplorer() {
  const [selected, setSelected] = useState(0);
  const current = levels[selected] ?? levels[0];
  return (
    <section
      className="architecture-explorer"
      aria-label="Architecture explorer"
    >
      <div
        className="architecture-steps"
        role="group"
        aria-label="Architecture layers"
      >
        {levels.map(({ title, icon: Icon }, index) => (
          <button
            className="button button-secondary"
            type="button"
            key={title}
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
          >
            <Icon size={18} aria-hidden="true" />
            {title}
          </button>
        ))}
      </div>
      <p aria-live="polite">{current.detail}</p>
      <Link className="action-link" href={current.href}>
        <span>Explore this layer</span>
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  );
}
