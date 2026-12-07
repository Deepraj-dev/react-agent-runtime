import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Atom,
  AudioLines,
  BookOpen,
  Braces,
  ChevronDown,
  GitFork,
  Layers3,
  Play,
  Radio,
  ShieldCheck,
  Terminal,
  Workflow,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CodeSample } from "./code-sample";
import {
  approvalExample,
  providerExample,
  retrievalExample,
  uiExample,
} from "./home-examples";
import { Reveal } from "./home-motion";
import { repository, sitePath } from "./site-data";

const orbitImageSizes =
  "(max-width: 780px) 96vw, (max-width: 1200px) 50vw, 620px";

const features = [
  {
    title: "Stream agent responses",
    detail:
      "Deliver ordered events through SSE, Fetch, or WebSockets and resume interrupted streams.",
    icon: AudioLines,
    href: "/docs/streaming",
  },
  {
    title: "Render generated UI",
    detail:
      "Turn validated model output into registered React components that update in place.",
    icon: Layers3,
    href: "/docs/generative-ui",
  },
  {
    title: "Review sensitive actions",
    detail:
      "Validate tool calls and pause state-changing actions for approval before they execute.",
    icon: ShieldCheck,
    href: "/docs/approvals",
  },
  {
    title: "Coordinate workflows",
    detail:
      "Compose steps, run work in parallel, and resume from a checkpoint.",
    icon: Workflow,
    href: "/docs/workflows",
  },
  {
    title: "Ground answers in sources",
    detail:
      "Retrieve relevant passages, budget the context, and preserve citations.",
    icon: Braces,
    href: "/docs/retrieval",
  },
  {
    title: "Inspect and replay runs",
    detail:
      "Record a redacted timeline and replay run state without calling the model again.",
    icon: Activity,
    href: "/docs/devtools",
  },
];

const stack = [
  { label: "React bindings", icon: Atom, href: "/docs/react" },
  { label: "TypeScript contracts", icon: Braces, href: "/docs/runtime" },
  { label: "Provider adapters", icon: Layers3, href: "/docs/providers" },
  { label: "MCP · AG-UI · A2A", icon: Radio, href: "/docs/protocols" },
];

const useCases = [
  {
    title: "Knowledge assistant",
    description:
      "Search a Markdown knowledge base and show readers the headings and line ranges behind each answer.",
    action: "Read the retrieval guide",
    href: "/docs/retrieval",
    icon: BookOpen,
    install: "npm install react-agent-runtime markdown-rag-toolkit",
    code: retrievalExample,
    language: "typescript",
    file: "server/search.ts",
  },
  {
    title: "Support operations copilot",
    description:
      "Let an agent draft a ticket update, then have a teammate approve the change before the tool executes.",
    action: "See how approvals work",
    href: "/docs/approvals",
    icon: ShieldCheck,
    install: "npm install react-agent-runtime zod",
    code: approvalExample,
    language: "typescript",
    file: "server/tickets.ts",
  },
  {
    title: "Interactive intake",
    description:
      "Render forms from validated UI documents using React components you’ve registered, then update individual fields or sections as new data arrives.",
    action: "Read the generative UI guide",
    href: "/docs/generative-ui",
    icon: Layers3,
    install: "npm install react-agent-runtime zod",
    code: uiExample,
    language: "tsx",
    file: "request-preview.tsx",
  },
];

export default function HomePage() {
  return (
    <>
      <section className="hero-section" aria-labelledby="hero-title">
        <div className="shell hero-grid">
          <div className="hero-copy">
            <p className="eyebrow hero-eyebrow">
              <span className="signal-dot" /> OPEN-SOURCE REACT INFRASTRUCTURE
            </p>
            <h1 id="hero-title">
              Build AI agents
              <br className="hero-break" /> <em>for React</em>
            </h1>
            <p className="hero-description">
              A TypeScript runtime for streaming responses, rendering generated
              UI, and keeping developers in control of what agents do.
            </p>
            <div className="hero-actions">
              <Link href="#quickstart-title" className="button button-primary">
                See the API key example{" "}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link href="/playground" className="button button-secondary">
                <Play size={17} aria-hidden="true" /> Try the playground
              </Link>
            </div>
            <p className="hero-note">
              Bring your own model in your app. Try the playground without a
              key.
            </p>
          </div>
          <figure className="hero-visual">
            <div className="orbit-art" aria-hidden="true">
              <Image
                src={sitePath("/runtime-orbit-glass-dark.jpg")}
                alt=""
                width={1440}
                height={960}
                sizes={orbitImageSizes}
                className="orbit-image orbit-image-dark"
              />
              <Image
                src={sitePath("/runtime-orbit-glass.jpg")}
                alt=""
                width={1440}
                height={960}
                sizes={orbitImageSizes}
                className="orbit-image orbit-image-light"
              />
            </div>
            <figcaption className="trace-card">
              <div className="trace-heading">
                <span>
                  <Terminal size={16} aria-hidden="true" /> EXAMPLE RUN
                </span>
                <span className="trace-status">
                  <i /> Completed
                </span>
              </div>
              <ol>
                <li>
                  <i /> <code>run.initializing</code>
                </li>
                <li>
                  <i /> <code>tool.completed</code>
                </li>
                <li>
                  <i /> <code>run.completed</code>
                </li>
              </ol>
            </figcaption>
          </figure>
        </div>
      </section>
      <div className="stack-strip">
        <div className="shell stack-inner">
          {stack.map(({ icon: Icon, label, href }) => (
            <Link href={href} key={href}>
              <Icon size={22} strokeWidth={1.65} aria-hidden="true" /> {label}
            </Link>
          ))}
        </div>
      </div>
      <section
        className="shell features-section"
        aria-labelledby="features-title"
      >
        <Reveal className="feature-intro">
          <div>
            <p className="eyebrow">RUNTIME CAPABILITIES</p>
            <h2 id="features-title">
              From the first token <br />
              to the final action.
            </h2>
          </div>
          <p>
            Use the pieces your app needs. Connect your own models and data,
            then follow every run from input to result.
          </p>
        </Reveal>
        <div className="feature-grid">
          {features.map(({ title, detail, icon: Icon, href }) => (
            <Link className="feature-card" href={href} key={href}>
              <span className="feature-icon">
                <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
              </span>
              <ArrowDownRight
                className="feature-arrow"
                size={18}
                aria-hidden="true"
              />
              <h3>{title}</h3>
              <p>{detail}</p>
            </Link>
          ))}
        </div>
      </section>
      <section
        className="shell home-quickstart"
        aria-labelledby="quickstart-title"
      >
        <div className="home-quickstart-copy">
          <h2 id="quickstart-title">Connect your own AI model</h2>
          <p>
            This Node.js example uses your OpenAI key and streams a model
            response through an agent run.
          </p>
          <ol>
            <li>
              Install the SDK and OpenAI adapter with{" "}
              <code>npm install react-agent-runtime @ai-sdk/openai</code>.
            </li>
            <li>
              Set <code>OPENAI_API_KEY</code> and <code>OPENAI_TEXT_MODEL</code>{" "}
              in your server environment.
            </li>
            <li>
              Register the model with the provider adapter and start a run.
            </li>
            <li>
              Forward text deltas from your server to React using the{" "}
              <Link href="/docs/streaming" className="text-link">
                streaming guide
              </Link>
              .
            </li>
          </ol>
          <Link href="/docs/providers" className="action-link">
            <span>Configure a provider</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <CodeSample
          code={providerExample}
          language="typescript"
          label="server/run-agent.ts"
        />
      </section>
      <section
        className="shell home-use-cases"
        aria-labelledby="use-cases-title"
      >
        <h2 id="use-cases-title">What you can build</h2>
        <ul>
          {useCases.map(
            ({
              title,
              description,
              action,
              href,
              icon: Icon,
              install,
              code,
              language,
              file,
            }) => (
              <li key={title}>
                <span className="feature-icon">
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <div className="home-use-case-copy">
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <Link href={href} className="action-link home-use-case-link">
                  <span>{action}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
                <details className="home-use-case-example">
                  <summary>
                    View the {title.toLowerCase()} example
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <CodeSample
                    code={install}
                    language="bash"
                    label="Install dependencies"
                  />
                  <CodeSample code={code} language={language} label={file} />
                </details>
              </li>
            ),
          )}
        </ul>
      </section>
      <section className="shell home-cta">
        <div>
          <p className="eyebrow">START BUILDING</p>
          <h2>Build your first agent</h2>
          <p>
            Set up the workspace, connect the React bindings, and inspect a run
            with DevTools.
          </p>
        </div>
        <div className="home-cta-actions">
          <Link href="/docs/quickstart" className="button button-primary">
            Get started <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <a href={repository} className="button button-secondary">
            <GitFork size={17} aria-hidden="true" /> View source
          </a>
        </div>
      </section>
    </>
  );
}
