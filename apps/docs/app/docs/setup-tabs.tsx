"use client";

import { GitFork, Package } from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

const methods = [
  { label: "Install with npm", icon: Package },
  { label: "Clone the repo", icon: GitFork },
] as const;

export function SetupTabs({
  npm,
  repository,
}: {
  npm: ReactNode;
  repository: ReactNode;
}) {
  const id = useId();
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        next = 1 - index;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = methods.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <div className="docs-setup">
      <div className="docs-setup-tabs" role="tablist" aria-label="Setup method">
        {methods.map(({ label, icon: Icon }, index) => (
          <button
            key={label}
            ref={(button) => {
              buttons.current[index] = button;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`}
            aria-selected={active === index}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => navigate(event, index)}
          >
            <Icon size={17} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {[npm, repository].map((content, index) => (
        <div
          key={methods[index]?.label}
          className="docs-setup-panel"
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={`${id}-tab-${index}`}
          tabIndex={0}
          hidden={active !== index}
        >
          {content}
        </div>
      ))}
    </div>
  );
}
