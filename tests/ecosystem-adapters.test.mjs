// @vitest-environment jsdom
import { defineFormStudioComponent } from "@react-agent-runtime/form-studio";
import {
  applyUiUpdate,
  createUiRegistry,
  parseUiDocument,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { createStateStore } from "@react-agent-runtime/state";
import { adaptStatelaneStore } from "@react-agent-runtime/statelane";
import { fireEvent, render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

describe("Statelane adapter", () => {
  it("delegates selection, batching, confirmation and rollback to the host store", () => {
    const backing = createStateStore({ label: "draft", visits: 0 });
    const store = adaptStatelaneStore({
      ...backing,
      commit: backing.setState,
      beginOptimistic(update) {
        const edit = backing.beginTransaction(update);
        return { confirm: edit.commit, rollback: edit.rollback };
      },
    });
    const onLabel = vi.fn();
    const stop = store.subscribeSelector((state) => state.label, onLabel);
    store.batch(() => {
      store.setState({ visits: 1 });
      store.setState({ label: "saved" });
    });
    expect(onLabel.mock.calls).toEqual([["saved", "draft"]]);
    expect(store.getInitialSnapshot()).toEqual({ label: "draft", visits: 0 });

    const older = store.beginTransaction({ label: "older" });
    const newer = store.beginTransaction({ label: "newer" });
    expect(store.getConfirmedSnapshot().label).toBe("saved");
    expect(older.commit()).toBe(true);
    expect(store.getSnapshot().label).toBe("newer");
    expect(newer.rollback()).toBe(true);
    expect(store.getSnapshot().label).toBe("older");
    expect(newer.commit()).toBe(false);
    stop();
    store.setState({ label: "done" });
    expect(onLabel).toHaveBeenCalledTimes(4);
  });
});

describe("Form Studio adapter", () => {
  const form = { schemaVersion: 1, id: "intake", title: "Intake", fields: [] };
  const wire = (props) => ({
    version: 1,
    root: { id: "generated", component: "Form", props },
  });

  function fixture() {
    const onSubmit = vi.fn();
    const context = { signal: new globalThis.AbortController().signal };
    const parseDocument = vi.fn((document) =>
      document.fields.every((field) => field?.type === "text")
        ? { success: true, document }
        : { success: false },
    );
    const renderer = ({ document, onSubmit }) =>
      createElement(
        "button",
        {
          onClick: () => {
            const values = { name: "Ada" };
            // Form Studio Kit provides context to callbacks that declare two parameters.
            if (onSubmit.length >= 2) onSubmit(values, context);
            else onSubmit(values);
          },
        },
        document.title,
      );
    const registry = createUiRegistry({
      Form: defineFormStudioComponent({ parseDocument, renderer, onSubmit }),
    });
    return { registry, onSubmit, context, parseDocument };
  }

  it("validates and renders a registered form with a host-owned submission callback", () => {
    const { registry, onSubmit, context } = fixture();
    const document = parseUiDocument(wire({ document: form }), registry);
    expect(registry.list()[0].propsSchema.required).toContain("document");
    const view = render(createElement(UiRenderer, { document }));
    try {
      expect(onSubmit).not.toHaveBeenCalled();
      fireEvent.click(view.getByRole("button", { name: "Intake" }));
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
        { name: "Ada" },
        context,
      );
    } finally {
      view.unmount();
    }
  });

  it("rejects invalid fields and model-supplied submission props", () => {
    const { registry, onSubmit, parseDocument } = fixture();
    expect(() =>
      parseUiDocument(wire({ document: form, onSubmit: "send" }), registry),
    ).toThrow("Props contain a reserved field");
    expect(parseDocument).not.toHaveBeenCalled();
    expect(() =>
      parseUiDocument(
        wire({ document: { ...form, fields: [{ type: "unknown" }] } }),
        registry,
      ),
    ).toThrow("Component props did not match");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps equivalent form instances and remounts revised forms with the same ID", () => {
    const { registry } = fixture();
    const initial = parseUiDocument(wire({ document: form }), registry);
    const equivalent = parseUiDocument(
      wire({
        document: {
          title: "Intake",
          fields: [],
          id: "intake",
          schemaVersion: 1,
        },
      }),
      registry,
    );
    const revised = applyUiUpdate(equivalent, {
      version: 1,
      targetId: "generated",
      baseRevision: 0,
      replacement: wire({ document: { ...form, fields: [{ type: "text" }] } })
        .root,
    });
    const view = render(createElement(UiRenderer, { document: initial }));
    try {
      const button = view.getByRole("button", { name: "Intake" });
      view.rerender(createElement(UiRenderer, { document: equivalent }));
      expect(view.getByRole("button", { name: "Intake" })).toBe(button);
      view.rerender(createElement(UiRenderer, { document: revised }));
      expect(view.getByRole("button", { name: "Intake" })).not.toBe(button);
    } finally {
      view.unmount();
    }
  });
});
