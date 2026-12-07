// @vitest-environment jsdom

import {
  applyUiUpdate,
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
  UiValidationError,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState } from "react";
import { renderToString } from "react-dom/server";
import { GenerativeUiDemo } from "../apps/docs/app/generative-ui-demo.tsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

afterEach(cleanup);

const textProps = z.strictObject({ text: z.string() });

function registry(overrides = {}) {
  return createUiRegistry({
    stack: defineUiComponent({
      description: "A group of nodes",
      props: z.strictObject({}),
      acceptsChildren: true,
      component: ({ children }) => createElement("section", null, children),
    }),
    text: defineUiComponent({
      description: "A plain text block",
      props: textProps,
      component: ({ text }) => createElement("p", null, text),
    }),
    ...overrides,
  });
}

const text = (id, value) => ({ id, component: "text", props: { text: value } });
const tree = (...children) => ({
  version: 1,
  root: { id: "root", component: "stack", children },
});
const patch = (revision, targetId, replacement) => ({
  version: 1,
  baseRevision: revision,
  targetId,
  replacement,
});

describe("generative UI documents", () => {
  it("describes registered schemas without exposing mutable registry metadata", () => {
    const catalog = registry();
    const [group, plainText] = catalog.list();
    expect(group).toMatchObject({ id: "stack", acceptsChildren: true });
    expect(plainText).toMatchObject({
      id: "text",
      acceptsChildren: false,
      propsSchema: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    });
    plainText.propsSchema.type = "number";
    expect(catalog.list()[1].propsSchema.type).toBe("object");
  });

  it("rejects unknown components, denied components, invalid props and unsupported versions", () => {
    const catalog = registry();
    expect(() =>
      parseUiDocument(tree({ id: "one", component: "constructor" }), catalog),
    ).toThrow(expect.objectContaining({ code: "component" }));
    expect(() =>
      parseUiDocument(tree(text("one", "example")), catalog, {
        allowedComponents: ["stack"],
      }),
    ).toThrow(expect.objectContaining({ code: "component" }));
    expect(() => parseUiDocument(tree(text("one", 3)), catalog)).toThrow(
      expect.objectContaining({ code: "props", path: "root.children.0.props" }),
    );
    expect(() => parseUiDocument({ ...tree(), version: 2 }, catalog)).toThrow(
      UiValidationError,
    );
  });

  it("rejects executable property accessors in wire documents and updates", () => {
    const catalog = registry();
    const readNode = vi.fn(() => text("one", "first"));
    const readChild = vi.fn(() => text("one", "first"));
    const readReplacement = vi.fn(() => text("one", "changed"));
    const document = parseUiDocument(tree(text("one", "first")), catalog);
    const accessorDocument = Object.defineProperty({ version: 1 }, "root", {
      enumerable: true,
      get: readNode,
    });
    const children = Object.defineProperty([], "0", {
      enumerable: true,
      get: readChild,
    });
    const update = Object.defineProperty(
      { version: 1, baseRevision: 0, targetId: "one" },
      "replacement",
      {
        enumerable: true,
        get: readReplacement,
      },
    );

    expect(() => parseUiDocument(accessorDocument, catalog)).toThrow(
      UiValidationError,
    );
    expect(() =>
      parseUiDocument(
        { version: 1, root: { id: "root", component: "stack", children } },
        catalog,
      ),
    ).toThrow(UiValidationError);
    expect(() => applyUiUpdate(document, update)).toThrow(UiValidationError);
    expect(readNode).not.toHaveBeenCalled();
    expect(readChild).not.toHaveBeenCalled();
    expect(readReplacement).not.toHaveBeenCalled();
  });

  it("rejects raw HTML props, event handlers and unsafe keys", () => {
    const catalog = registry();
    for (const props of [
      { text: "one", dangerouslySetInnerHTML: { __html: "<b>Unsafe</b>" } },
      { text: "one", onClick: "unexpected" },
      JSON.parse('{"text":"one","__proto__":{"polluted":true}}'),
    ]) {
      expect(() =>
        parseUiDocument(tree({ id: "one", component: "text", props }), catalog),
      ).toThrow(expect.objectContaining({ code: "props" }));
    }
  });

  it("checks layout constraints, duplicate IDs, and document limits", () => {
    const catalog = registry();
    expect(() =>
      parseUiDocument(
        tree(text("one", "first"), text("one", "second")),
        catalog,
      ),
    ).toThrow(/IDs must be unique/);
    expect(() =>
      parseUiDocument(
        tree({ ...text("one", "first"), children: [text("two", "second")] }),
        catalog,
      ),
    ).toThrow(/does not accept child/);
    expect(() =>
      parseUiDocument(tree(text("one", "first")), catalog, { maxNodes: 1 }),
    ).toThrow(expect.objectContaining({ code: "limit" }));
    expect(() =>
      parseUiDocument(tree(text("one", "first")), catalog, { maxDepth: 1 }),
    ).toThrow(expect.objectContaining({ code: "limit" }));
    expect(() =>
      parseUiDocument(tree(text("one", "x".repeat(32_769))), catalog),
    ).toThrow(expect.objectContaining({ code: "limit" }));
  });

  it("updates one branch and preserves untouched references and the earlier revision", () => {
    const catalog = registry();
    const initial = parseUiDocument(
      tree(text("one", "first"), text("two", "second")),
      catalog,
    );
    const updated = applyUiUpdate(
      initial,
      patch(0, "one", text("one", "changed")),
    );

    expect(updated.revision).toBe(1);
    expect(updated.root.children[0].props.text).toBe("changed");
    expect(updated.root.children[1]).toBe(initial.root.children[1]);
    expect(initial.root.children[0].props.text).toBe("first");
    expect(Object.isFrozen(updated.root.children[0].props)).toBe(true);

    expect(() =>
      applyUiUpdate(updated, patch(0, "one", text("one", "stale"))),
    ).toThrow(expect.objectContaining({ code: "revision" }));
  });

  it("rejects invalid updates without relaxing document policy or global limits", () => {
    const catalog = registry({
      restricted: defineUiComponent({
        description: "Restricted",
        props: textProps,
        component: () => null,
      }),
    });
    const fixture = tree(
      { id: "group", component: "stack" },
      text("other", "second"),
    );
    const document = parseUiDocument(fixture, catalog, {
      allowedComponents: ["stack", "text"],
      maxNodes: 3,
    });

    expect(() =>
      applyUiUpdate(
        document,
        patch(0, "other", {
          ...text("other", "changed"),
          component: "restricted",
        }),
      ),
    ).toThrow(expect.objectContaining({ code: "component" }));
    expect(() =>
      applyUiUpdate(
        document,
        patch(0, "group", {
          id: "group",
          component: "stack",
          children: [text("new", "overflow")],
        }),
      ),
    ).toThrow(expect.objectContaining({ code: "limit" }));

    const larger = parseUiDocument(fixture, catalog);
    expect(() =>
      applyUiUpdate(
        larger,
        patch(0, "group", {
          id: "group",
          component: "stack",
          children: [text("other", "duplicate")],
        }),
      ),
    ).toThrow(/IDs must be unique/);
    expect(() =>
      applyUiUpdate(larger, patch(0, "other", text("different", "renamed"))),
    ).toThrow(/retain its target/);
    expect(document.revision).toBe(0);
  });
});

describe("generative UI renderer", () => {
  it("renders model text as text and rejects forged renderer input", () => {
    const catalog = registry();
    const raw = "<strong>Literal text</strong>";
    const document = parseUiDocument(tree(text("one", raw)), catalog);
    const markup = renderToString(createElement(UiRenderer, { document }));
    expect(markup).toContain("&lt;strong&gt;Literal text&lt;/strong&gt;");
    expect(markup).not.toContain("<strong>");

    const fake = {
      root: {
        id: "fake",
        component: "strong",
        props: { dangerouslySetInnerHTML: { __html: raw } },
        children: [],
      },
    };
    const rejected = renderToString(
      createElement(UiRenderer, { document: fake }),
    );
    expect(rejected).not.toContain("<strong>");
    expect(rejected).toContain("could not be displayed");
  });

  it("keeps sibling component state and skips its render when a patch updates another node", () => {
    const observe = vi.fn();
    function Counter() {
      observe();
      const [clicks, setClicks] = useState(0);
      return createElement(
        "button",
        { onClick: () => setClicks(clicks + 1) },
        `Clicks ${clicks}`,
      );
    }

    const catalog = registry({
      counter: defineUiComponent({
        description: "A counter",
        props: z.strictObject({}),
        component: Counter,
      }),
    });
    const first = parseUiDocument(
      tree(text("one", "old"), { id: "two", component: "counter" }),
      catalog,
    );
    const view = render(createElement(UiRenderer, { document: first }));
    fireEvent.click(screen.getByRole("button", { name: "Clicks 0" }));
    const renders = observe.mock.calls.length;
    const updated = applyUiUpdate(first, patch(0, "one", text("one", "new")));
    view.rerender(createElement(UiRenderer, { document: updated }));

    expect(screen.getByText("new")).toBeDefined();
    expect(screen.getByRole("button", { name: "Clicks 1" })).toBeDefined();
    expect(observe).toHaveBeenCalledTimes(renders);
  });

  it("isolates a failing client component and recovers after a replacement", () => {
    const catalog = registry({
      broken: defineUiComponent({
        description: "A failing component",
        props: z.strictObject({}),
        component: () => {
          throw new Error("render error");
        },
      }),
    });
    const document = parseUiDocument(
      tree({ id: "first", component: "broken" }, text("second", "sibling")),
      catalog,
    );
    const onCaughtError = vi.fn();
    const view = render(createElement(UiRenderer, { document }), {
      onCaughtError,
    });
    expect(onCaughtError).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain(
      "could not be displayed",
    );
    expect(screen.getByText("sibling")).toBeDefined();

    const updated = applyUiUpdate(
      document,
      patch(0, "first", text("first", "recovered")),
    );
    view.rerender(createElement(UiRenderer, { document: updated }));
    expect(screen.getByText("recovered")).toBeDefined();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("updates and resets the mock dashboard on the docs page", () => {
    render(createElement(GenerativeUiDemo));
    expect(screen.getByText("182 ms")).toBeDefined();
    expect(screen.getByRole("table", { name: "Service status" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Apply mock update" }));
    expect(screen.getByText("146 ms")).toBeDefined();
    expect(screen.getByText("99.9%")).toBeDefined();
    expect(screen.getByRole("status").textContent).toBe(
      "API latency updated to 146 ms.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset demo" }));
    expect(screen.getByText("182 ms")).toBeDefined();
  });
});
