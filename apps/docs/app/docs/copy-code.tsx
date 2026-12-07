"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function CopyCode({ code }: { code: string }) {
  const [status, setStatus] = useState<"copy" | "copied" | "failed">("copy");

  useEffect(() => {
    if (status === "copy") return;
    const timeout = window.setTimeout(() => setStatus("copy"), 2500);
    return () => window.clearTimeout(timeout);
  }, [status]);

  return (
    <button
      type="button"
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setStatus("copied");
        } catch {
          setStatus("failed");
        }
      }}
    >
      {status === "copied" ? (
        <Check size={13} aria-hidden="true" />
      ) : (
        <Copy size={13} aria-hidden="true" />
      )}
      {status === "copied"
        ? "Copied"
        : status === "failed"
          ? "Copy failed"
          : "Copy code"}
    </button>
  );
}
