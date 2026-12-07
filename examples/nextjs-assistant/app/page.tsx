"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

export default function Assistant() {
  const [prompt, setPrompt] = useState("Explain how agent checkpoints work.");
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("Ready");
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || !prompt.trim()) return;

    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setStatus("Streaming response…");
    setAnswer("");

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const failure: unknown = await response.json().catch(() => null);
        const message =
          typeof failure === "object" &&
          failure !== null &&
          "error" in failure &&
          typeof failure.error === "string"
            ? failure.error
            : "The assistant could not start.";
        throw new Error(message);
      }
      if (!response.body)
        throw new Error("The server returned an empty response.");

      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (
            done ||
            active.current !== controller ||
            controller.signal.aborted
          )
            break;
          setAnswer((previous) => previous + value);
        }
      } finally {
        reader.releaseLock();
      }
      if (active.current === controller) {
        setStatus(controller.signal.aborted ? "Stopped" : "Complete");
      }
    } catch (error) {
      if (active.current === controller) {
        setStatus(
          controller.signal.aborted
            ? "Stopped"
            : error instanceof Error
              ? error.message
              : "Something went wrong.",
        );
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <main>
      <h1>Streaming assistant</h1>
      <p>Send a prompt to the server and read the answer as it arrives.</p>
      <form onSubmit={submit}>
        <label htmlFor="prompt">Prompt</label>
        <textarea
          id="prompt"
          value={prompt}
          maxLength={2_000}
          required
          onChange={(event) => setPrompt(event.target.value)}
        />
        <div className="actions">
          <button type="submit" disabled={pending || !prompt.trim()}>
            Send prompt
          </button>
          <button
            type="button"
            disabled={!pending}
            onClick={() => active.current?.abort()}
          >
            Stop
          </button>
        </div>
      </form>
      <p role="status">{status}</p>
      <section aria-labelledby="answer">
        <h2 id="answer">Response</h2>
        <pre>{answer || "Your response will appear here."}</pre>
      </section>
    </main>
  );
}
