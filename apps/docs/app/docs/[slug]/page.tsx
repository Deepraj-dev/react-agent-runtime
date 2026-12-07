import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidElement } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, ArrowRight, ChevronDown, FileCode2 } from "lucide-react";
import { CodeSample } from "../../code-sample";
import { docPages, sectionAnchor } from "../catalog";
import { ArchitectureExplorer } from "../architecture-explorer";
import {
  docsHref,
  getDocBody,
  getDocSetup,
  getNextJsExampleFiles,
} from "../source";
import { SetupTabs } from "../setup-tabs";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return docPages.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const doc = docPages.find((page) => page.slug === slug);
  return doc ? { title: doc.title, description: doc.description } : {};
}

function DocMarkdown({ markdown }: { markdown: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h2({ children }) {
          return (
            <h2
              id={
                typeof children === "string"
                  ? sectionAnchor(children)
                  : undefined
              }
            >
              {children}
            </h2>
          );
        },
        a({ href, children }) {
          return href ? (
            <Link href={docsHref(href)}>{children}</Link>
          ) : (
            <span>{children}</span>
          );
        },
        table({ children }) {
          return (
            <div className="docs-table">
              <table>{children}</table>
            </div>
          );
        },
        pre({ children }) {
          if (
            !isValidElement<{ children?: string; className?: string }>(
              children,
            ) ||
            typeof children.props.children !== "string"
          )
            return <pre>{children}</pre>;
          const { children: raw, className } = children.props;
          const code = raw.trimEnd();
          const language = className?.replace("language-", "") ?? "text";
          return <CodeSample code={code} language={language} />;
        },
      }}
    >
      {markdown}
    </ReactMarkdown>
  );
}

type ExampleFile = Awaited<ReturnType<typeof getNextJsExampleFiles>>[number];

function ExampleFiles({ files }: { files: readonly ExampleFile[] }) {
  return (
    <div className="docs-example-files">
      {files.map(({ path, code, language }) => (
        <details key={path}>
          <summary>
            <FileCode2 size={17} aria-hidden="true" />
            <span>{path}</span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <CodeSample code={code} language={language} label={path} />
        </details>
      ))}
    </div>
  );
}

export default async function DocsPage({ params }: Props) {
  const { slug } = await params;
  const index = docPages.findIndex((page) => page.slug === slug);
  const doc = docPages[index];
  if (!doc) notFound();
  const previous = docPages[index - 1];
  const next = docPages[index + 1];
  const [body, exampleFiles] = await Promise.all([
    getDocBody(doc),
    slug === "nextjs-example" ? getNextJsExampleFiles() : [],
  ]);
  const setup = getDocSetup(slug, body);
  const workspaceFiles = exampleFiles.filter(
    ({ path }) => path === "package.json" || path === "tsconfig.json",
  );
  const sharedFiles = exampleFiles.filter(
    (file) => !workspaceFiles.includes(file),
  );

  return (
    <article className="docs-article">
      <header className="docs-article-header">
        <h1>{doc.title}</h1>
        <p className="docs-lead">{doc.description}</p>
      </header>
      {slug === "architecture" && <ArchitectureExplorer />}
      <div className="docs-prose">
        {setup ? (
          <>
            {setup.intro && <DocMarkdown markdown={setup.intro} />}
            <SetupTabs
              npm={<DocMarkdown markdown={setup.npm} />}
              repository={
                <>
                  <DocMarkdown markdown={setup.repository} />
                  {workspaceFiles.length > 0 && (
                    <ExampleFiles files={workspaceFiles} />
                  )}
                </>
              }
            />
            <DocMarkdown markdown={setup.shared} />
          </>
        ) : (
          <DocMarkdown markdown={body} />
        )}
        {sharedFiles.length > 0 && <ExampleFiles files={sharedFiles} />}
      </div>
      <nav
        className="docs-pagination"
        aria-label="Adjacent documentation pages"
      >
        {previous ? (
          <Link href={`/docs/${previous.slug}`} rel="prev">
            <ArrowLeft size={17} aria-hidden="true" />
            <span>
              <small>Previous</small>
              {previous.title}
            </span>
          </Link>
        ) : null}
        {next && (
          <Link href={`/docs/${next.slug}`} rel="next">
            <span>
              <small>Next</small>
              {next.title}
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </nav>
    </article>
  );
}
