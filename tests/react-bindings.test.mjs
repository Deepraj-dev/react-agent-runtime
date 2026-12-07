// @vitest-environment jsdom

/* global document */
import { createMockAgent } from "@react-agent-runtime/core";
import {
  createAgentBindings,
  createAgentClient,
} from "@react-agent-runtime/react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentDemo } from "../apps/docs/app/agent-demo.tsx";

const {
  AgentProvider,
  useAgent,
  useAgentEvents,
  useAgentSelector,
  useAgentState,
} = createAgentBindings();

function makeClient() {
  return createAgentClient({
    agents: { assistant: createMockAgent("fixture") },
  });
}

function withClient(client) {
  return function Wrapper({ children }) {
    return createElement(
      StrictMode,
      null,
      createElement(AgentProvider, { client }, children),
    );
  };
}

afterEach(cleanup);

describe("React agent bindings", () => {
  it("reports a provider configuration error during server rendering", () => {
    function MissingProvider() {
      useAgent("assistant");
      return null;
    }
    expect(() => renderToString(createElement(MissingProvider))).toThrow(
      /matching AgentProvider/,
    );
  });

  it("executes an agent and renders its lifecycle status", async () => {
    let complete;
    const pending = new Promise((resolve) => {
      complete = resolve;
    });
    const client = createAgentClient({
      agents: { assistant: { run: () => pending } },
    });
    const { result } = renderHook(() => useAgent("assistant"), {
      wrapper: withClient(client),
    });
    const execute = result.current.execute;

    expect(result.current.status).toBe("idle");
    let run;
    await act(async () => {
      run = execute("request", { sessionId: "session" });
    });
    expect(result.current.status).toBe("running");
    expect(result.current.run).toBe(run);
    expect(result.current.execute).toBe(execute);
    expect(run.sessionId).toBe("session");

    await act(async () => {
      complete("response");
      await expect(run.result).resolves.toEqual({
        status: "completed",
        output: "response",
      });
    });
    expect(result.current.status).toBe("completed");
  });

  it("keeps the newest run when an initializing listener starts another execution", async () => {
    const client = makeClient();
    const { result } = renderHook(() => useAgent("assistant"), {
      wrapper: withClient(client),
    });

    let nested;
    await act(async () => {
      const { execute } = result.current;
      const unsubscribe = client.subscribe((event) => {
        if (event.runId === "run-1" && event.type === "run.initializing") {
          nested = execute("nested");
        }
      });
      try {
        const first = execute("first");
        await Promise.all([first.result, nested?.result]);
      } finally {
        unsubscribe();
      }
    });

    expect(nested?.runId).toBe("run-2");
    expect(result.current.run).toBe(nested);
    expect(result.current.status).toBe("completed");
  });

  it("can cancel immediately after execute before the hook rerenders", async () => {
    const handler = vi.fn();
    const client = createAgentClient({
      agents: { assistant: { run: handler } },
    });
    const { result } = renderHook(() => useAgent("assistant"), {
      wrapper: withClient(client),
    });

    await act(async () => {
      const { execute, cancel } = result.current;
      const run = execute("request");
      cancel();
      await expect(run.result).resolves.toEqual({
        status: "cancelled",
        reason: "requested",
      });
    });

    expect(result.current.status).toBe("cancelled");
    expect(handler).not.toHaveBeenCalled();
  });

  it("tracks runs on the replacement provider even when run IDs are reused", async () => {
    const firstClient = makeClient();
    const secondClient = makeClient();

    function Runner({ capture }) {
      const agent = useAgent("assistant");
      return createElement(
        "button",
        {
          onClick: () => capture(agent.execute("request")),
        },
        agent.status,
      );
    }

    const capture = vi.fn();
    const view = (client) =>
      createElement(
        AgentProvider,
        { client },
        createElement(Runner, { capture }),
      );
    const tree = render(view(firstClient));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "idle" }));
      await capture.mock.lastCall[0].result;
    });

    tree.rerender(view(secondClient));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "idle" }));
      await capture.mock.lastCall[0].result;
    });
    const [[first], [second]] = capture.mock.calls;
    expect(second.runId).toBe(first.runId);
    expect(second).not.toBe(first);
    expect(screen.getByRole("button").textContent).toBe("completed");
  });

  it("tracks a single run and skips renders for unrelated run updates", async () => {
    const client = makeClient();
    const first = client.run("assistant", null);
    await first.result;
    const renders = vi.fn();

    const { result } = renderHook(
      () => {
        renders();
        return useAgentState(first.runId);
      },
      { wrapper: withClient(client) },
    );

    const snapshot = result.current;
    const initialRenders = renders.mock.calls.length;
    await act(async () => {
      await client.run("assistant", null).result;
    });

    expect(snapshot.status).toBe("completed");
    expect(result.current).toBe(snapshot);
    expect(renders).toHaveBeenCalledTimes(initialRenders);
  });

  it("supports custom selector equality for derived objects", async () => {
    const client = makeClient();
    const { result } = renderHook(
      () =>
        useAgentSelector(
          (state) => ({
            hasCompleted: Object.values(state.runs).some(
              ({ status }) => status === "completed",
            ),
          }),
          (left, right) => left.hasCompleted === right.hasCompleted,
        ),
      { wrapper: withClient(client) },
    );

    expect(result.current.hasCompleted).toBe(false);
    await act(async () => {
      await client.run("assistant", null).result;
    });
    expect(result.current.hasCompleted).toBe(true);
    const previous = result.current;
    await act(async () => {
      await client.run("assistant", null).result;
    });

    expect(result.current).toBe(previous);
  });

  it("replaces an event listener and cleans up subscriptions under Strict Mode", async () => {
    const client = makeClient();
    const subscribe = client.subscribe;
    const active = new Set();
    client.subscribe = (listener) => {
      const stop = subscribe(listener);
      active.add(stop);
      return () => {
        active.delete(stop);
        stop();
      };
    };

    const initial = vi.fn();
    const updated = vi.fn();
    const { rerender, unmount } = renderHook(
      (listener) => useAgentEvents(listener),
      {
        initialProps: initial,
        wrapper: withClient(client),
      },
    );

    expect(active.size).toBe(1);
    rerender(updated);
    expect(active.size).toBe(1);
    await act(async () => {
      await client.run("assistant", null).result;
    });
    expect(initial).not.toHaveBeenCalled();
    expect(updated.mock.calls.map(([event]) => event.type)).toEqual([
      "run.initializing",
      "run.running",
      "run.completed",
    ]);

    unmount();
    expect(active.size).toBe(0);
    await client.run("assistant", null).result;
    expect(updated).toHaveBeenCalledTimes(3);
  });

  it("hydrates the initial snapshot and then switches to the current client state", async () => {
    function RunCount() {
      const count = useAgentSelector((state) => Object.keys(state.runs).length);
      return createElement("output", null, count);
    }

    const serverClient = makeClient();
    const client = makeClient();
    const container = document.createElement("div");
    const element = (agentClient) =>
      createElement(
        AgentProvider,
        { client: agentClient },
        createElement(RunCount),
      );
    container.innerHTML = renderToString(element(serverClient));
    expect(container.textContent).toBe("0");

    await client.run("assistant", null).result;
    let root;
    const onRecoverableError = vi.fn();
    try {
      await act(async () => {
        root = hydrateRoot(container, element(client), { onRecoverableError });
      });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container.textContent).toBe("1");
    } finally {
      if (root) await act(async () => root.unmount());
    }
  });
});

it("runs the docs mock demo from its button and renders the result", async () => {
  render(createElement(AgentDemo));
  const demo = within(screen.getByRole("region", { name: "Mock agent demo" }));
  expect(demo.getByRole("status").textContent).toBe("idle");

  await act(async () => {
    fireEvent.click(demo.getByRole("button", { name: "Run mock agent" }));
  });

  expect(demo.getByRole("status").textContent).toBe(
    "completed. Hello from the mock agent.",
  );
  const devtools = within(
    screen.getByRole("region", { name: "Agent DevTools" }),
  );
  expect(devtools.getByText(/run\.completed/)).toBeTruthy();
});
