"use client";

import type { DevToolsRecorder } from "@react-agent-runtime/devtools";
import {
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
  UiValidationError,
  type UiDocument,
  type UiRegistry,
} from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import {
  createToolRegistry,
  defineTool,
  ToolError,
  type ToolExecutor,
} from "@react-agent-runtime/tools";
import { useId, useRef, useState } from "react";
import { z } from "zod";
import { Dropdown, TextAreaField, TextField } from "./controls";

const registryName = z
  .string()
  .trim()
  .regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/);
const notice = defineUiComponent({
  description: "A short notice rendered by the host app.",
  props: z.strictObject({
    message: z.string().trim().min(1).max(120),
    tone: z.enum(["info", "warning"]),
  }),
  component: ({ message, tone }) => (
    <div className="scenario-result">
      <strong>{tone === "warning" ? "Warning" : "Information"}</strong>
      <p>{message}</p>
    </div>
  ),
});

export function ComponentRegistryDemo() {
  const [name, setName] = useState("notice");
  const [json, setJson] = useState(
    '{"message":"Your draft is ready.","tone":"info"}',
  );
  const [registered, setRegistered] = useState<{
    name: string;
    registry: UiRegistry;
  }>();
  const [preview, setPreview] = useState<UiDocument>();
  const [status, setStatus] = useState("Register a component to begin.");

  function register() {
    const result = registryName.safeParse(name);
    if (!result.success) {
      setStatus(
        "Start the name with a letter and use only letters, numbers, hyphens, or underscores.",
      );
      return;
    }
    setRegistered({
      name: result.data,
      registry: createUiRegistry({ [result.data]: notice }),
    });
    setPreview(undefined);
    setStatus(`Registered ${result.data}. You can now validate and render it.`);
  }

  function render() {
    if (!registered) return;
    try {
      const props: unknown = JSON.parse(json);
      setPreview(
        parseUiDocument(
          {
            version: 1,
            root: { id: "preview", component: registered.name, props },
          },
          registered.registry,
          { allowedComponents: [registered.name] },
        ),
      );
      setStatus("Props validated. Preview updated.");
    } catch (error) {
      setPreview(undefined);
      setStatus(
        error instanceof UiValidationError
          ? "Props rejected. Use a message of up to 120 characters and a tone of info or warning."
          : "Enter valid JSON before rendering.",
      );
    }
  }

  return (
    <section aria-labelledby="component-registry-title">
      <h2 id="component-registry-title">Register a React component</h2>
      <p className="scenario-description">
        Register the playground’s notice component under a name, then supply the
        JSON props a model might return.
      </p>
      <div className="scenario-fields">
        <TextField
          label="Component name"
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
        />
        <TextAreaField
          label="Component props as JSON"
          value={json}
          maxLength={1_000}
          onChange={(event) => setJson(event.target.value)}
        />
      </div>
      <div className="scenario-actions">
        <button
          className="button button-secondary"
          type="button"
          onClick={register}
        >
          Register component
        </button>
        <button
          className="button button-primary"
          type="button"
          disabled={!registered}
          onClick={render}
        >
          Render preview
        </button>
      </div>
      <p role="status" className="scenario-note">
        {status}
      </p>
      {preview && <UiRenderer document={preview} />}
    </section>
  );
}

const textInput = z.strictObject({ text: z.string().trim().min(1).max(160) });
const textTools = {
  uppercase: defineTool({
    description: "Convert text to uppercase.",
    input: textInput,
    output: z.string(),
    execute: ({ text }) => text.toUpperCase(),
  }),
  count: defineTool({
    description: "Count whitespace-separated words.",
    input: textInput,
    output: z.number().int().positive(),
    execute: ({ text }) => text.split(/\s+/).length,
  }),
};
const operations = [
  { value: "uppercase", label: "Uppercase text" },
  { value: "count", label: "Count words" },
] as const;

export function ToolRegistryDemo({ recorder }: { recorder: DevToolsRecorder }) {
  const scope = useId();
  const nextRegistry = useRef(0);
  const [name, setName] = useState("formatText");
  const [operation, setOperation] =
    useState<keyof typeof textTools>("uppercase");
  const [json, setJson] = useState('{"text":"Hello from the playground"}');
  const [registered, setRegistered] = useState<{
    name: string;
    registry: ToolExecutor;
  }>();
  const [status, setStatus] = useState("Register a tool to begin.");
  const [busy, setBusy] = useState(false);

  function register() {
    const result = registryName.safeParse(name);
    if (!result.success) {
      setStatus(
        "Start the name with a letter and use only letters, numbers, hyphens, or underscores.",
      );
      return;
    }
    const source = `tool-demo/${scope}/${++nextRegistry.current}`;
    const registry = createToolRegistry(
      { [result.data]: textTools[operation] },
      {
        onTrace: (event) => recorder.recordTool(event, source),
      },
    );
    setRegistered({ name: result.data, registry });
    setStatus(
      `Registered ${result.data}. ${registry.listTools()[0]?.description ?? ""}`,
    );
  }

  async function execute() {
    if (!registered || busy) return;
    try {
      const input: unknown = JSON.parse(json);
      setBusy(true);
      const result = await registered.registry.executeUnknown(
        registered.name,
        input,
      );
      setStatus(`Result: ${String(result)}`);
    } catch (error) {
      setStatus(
        error instanceof ToolError
          ? error.message
          : "Enter valid JSON before running the tool.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="tool-registry-title">
      <h2 id="tool-registry-title">Register and run a tool</h2>
      <p className="scenario-description">
        Choose a local text handler, register it under a name, and send a JSON
        payload through the tool registry.
      </p>
      <div className="scenario-fields">
        <TextField
          label="Tool name"
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
        />
        <Dropdown
          label="Tool handler"
          options={operations}
          value={operation}
          onChange={setOperation}
        />
        <TextAreaField
          label="Tool input as JSON"
          value={json}
          maxLength={1_000}
          onChange={(event) => setJson(event.target.value)}
        />
      </div>
      <div className="scenario-actions">
        <button
          className="button button-secondary"
          type="button"
          disabled={busy}
          onClick={register}
        >
          Register tool
        </button>
        <button
          className="button button-primary"
          type="button"
          disabled={!registered || busy}
          onClick={() => void execute()}
        >
          Run registered tool
        </button>
      </div>
      <p role="status" className="scenario-output">
        {status}
      </p>
    </section>
  );
}
