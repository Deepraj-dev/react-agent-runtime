export const docGroups = [
  {
    label: "Get started",
    pages: [
      {
        slug: "quickstart",
        title: "Quickstart",
        description:
          "Run a mock agent in the workspace and subscribe to its lifecycle.",
        section: "Try the core runtime",
      },
      {
        slug: "nextjs-example",
        title: "Full Next.js project",
        description:
          "Run a complete streaming assistant with an OpenAI key, a server route, and a React UI.",
        file: "nextjs-example",
      },
      {
        slug: "nextjs-packages",
        title: "Next.js package examples",
        description:
          "Install individual runtime packages and use them in a Next.js App Router project.",
        file: "nextjs-packages",
      },
      {
        slug: "architecture",
        title: "Architecture",
        description:
          "How the runtime, React bindings, and optional packages fit together.",
        file: "architecture",
      },
    ],
  },
  {
    label: "Build with the runtime",
    pages: [
      {
        slug: "runtime",
        title: "Runtime and state",
        description:
          "Track run lifecycle, manage state, and use optimistic transactions.",
        section: "Track application and run state",
      },
      {
        slug: "react",
        title: "React hooks",
        description:
          "Connect an agent client to React and subscribe to the state you need.",
        section: "Bind an agent to React",
      },
      {
        slug: "streaming",
        title: "Streaming",
        description: "Read, order, and resume streamed events.",
        section: "Read an ordered stream",
      },
      {
        slug: "providers",
        title: "Model providers",
        description:
          "Configure a model provider and bring your own credentials on the server.",
        section: "Bring your own AI provider",
      },
      {
        slug: "tools",
        title: "Typed tools",
        description:
          "Define input and output schemas and execute typed tools through the registry.",
        section: "Define and call a tool",
      },
      {
        slug: "approvals",
        title: "Human approvals",
        description:
          "Review tool operations before execution and inspect their audit history.",
        section: "Review tool calls before execution",
      },
      {
        slug: "generative-ui",
        title: "Generative UI",
        description:
          "Render registered components and update them from validated UI documents.",
        section: "Render structured UI",
      },
      {
        slug: "workflows",
        title: "Workflows",
        description:
          "Compose workflow steps and resume a paused run from a checkpoint.",
        section: "Run a workflow",
      },
      {
        slug: "langgraph",
        title: "LangGraph integration",
        description:
          "Call a compiled LangGraph graph from a runtime workflow step and map its result.",
        file: "langgraph",
      },
      {
        slug: "memory",
        title: "Memory and prompts",
        description:
          "Compose budgeted prompts with session memory and dynamic context.",
        section: "Compose a prompt with session memory",
      },
      {
        slug: "retrieval",
        title: "Retrieval and citations",
        description:
          "Use Markdown retrieval and add verifiable citations to answers.",
        section: "Retrieve from Markdown sources",
      },
    ],
  },
  {
    label: "Integrate and operate",
    pages: [
      {
        slug: "api-reference",
        title: "API reference",
        description:
          "Look up public entry points, function signatures, return values, and adapters.",
        file: "api-reference",
      },
      {
        slug: "security",
        title: "Security",
        description:
          "Protect model credentials, authorize tool calls, and limit what agents can execute.",
        file: "security",
      },
      {
        slug: "protocols",
        title: "MCP, AG-UI, and A2A",
        description:
          "Connect the runtime to external tools, UI streams, and agents.",
        section: "Connect MCP, AG-UI, and A2A",
      },
      {
        slug: "ecosystem",
        title: "Statelane and Form Studio",
        description:
          "Connect an external store and register a schema-driven form renderer.",
        section: "Use React Statelane and Form Studio Kit",
      },
      {
        slug: "devtools",
        title: "DevTools and replay",
        description:
          "Inspect, record, and replay agent runs and export OpenTelemetry events.",
        section: "Inspect and replay agent runs",
      },
      {
        slug: "performance",
        title: "Performance",
        description:
          "Runtime workload, render count, heap, and bundle-size measurements.",
        file: "performance",
      },
      {
        slug: "migration",
        title: "Migration guide",
        description:
          "Adopt the runtime incrementally in an existing React app.",
        file: "migration",
      },
      {
        slug: "troubleshooting",
        title: "Troubleshooting",
        description:
          "Debug common runtime, streaming, model, and approval issues.",
        file: "troubleshooting",
      },
    ],
  },
] as const;

type Group = (typeof docGroups)[number];
export type DocPage = Group["pages"][number];
export const docPages: readonly DocPage[] = docGroups.flatMap((group) =>
  Array.from<DocPage>(group.pages),
);

export function sectionAnchor(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replaceAll(" ", "-");
}
