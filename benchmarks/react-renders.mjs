import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import {
  createAgentBindings,
  createAgentClient,
} from "@react-agent-runtime/react";

export async function measureReactRenders(unrelatedRuns) {
  const dom = new JSDOM("<!doctype html><div id='root'></div>");
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = await import("react-dom/client");
  const selected = Promise.withResolvers();
  const client = createAgentClient({
    agents: {
      mock: {
        run: ({ input }) => (input === "selected" ? selected.promise : "ok"),
      },
    },
  });
  const { AgentProvider, useAgentState } = createAgentBindings();
  const run = client.run("mock", "selected");
  let renders = 0;

  function SelectedRun() {
    renders++;
    return createElement("span", null, useAgentState(run.runId)?.status);
  }

  const container = dom.window.document.getElementById("root");
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(AgentProvider, { client }, createElement(SelectedRun)),
      ),
    );
    assert.equal(container.textContent, "running");
    const mounted = renders;

    await act(async () => {
      for (let index = 0; index < unrelatedRuns; index++) {
        await client.run("mock", "unrelated").result;
      }
    });
    const afterUnrelated = renders;
    await act(async () => {
      selected.resolve("ok");
      await run.result;
    });

    assert.equal(container.textContent, "completed");
    assert.equal(afterUnrelated - mounted, 0);
    assert.equal(renders - afterUnrelated, 1);
    return {
      unrelatedRuns,
      initialRenders: mounted,
      unrelatedRenders: afterUnrelated - mounted,
      selectedCompletionRenders: renders - afterUnrelated,
    };
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
}
