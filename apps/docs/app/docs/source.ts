import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";
import { cache } from "react";
import { type DocPage, docGroups, docPages, sectionAnchor } from "./catalog";
import { repository } from "../site-data";
import { migration, troubleshooting } from "./troubleshooting";

const readProjectFile = (file: string) =>
  readFile(resolve(process.cwd(), "../..", file), "utf8");
const readReadme = cache(() => readProjectFile("README.md"));

const nextJsExampleFiles = [
  [".env.example", "bash"],
  ["package.json", "json"],
  ["tsconfig.json", "json"],
  ["app/layout.tsx", "tsx"],
  ["app/api/assistant/route.ts", "typescript"],
  ["app/page.tsx", "tsx"],
  ["app/styles.css", "css"],
] as const;

export const getNextJsExampleFiles = cache(() =>
  Promise.all(
    nextJsExampleFiles.map(async ([path, language]) => ({
      path,
      language,
      code: (
        await readProjectFile(`examples/nextjs-assistant/${path}`)
      ).trimEnd(),
    })),
  ),
);

const quickstart = `## Set up the workspace

Build the runtime packages from the workspace while the first npm release is pending. Use Node.js 24 or newer and pnpm 12.10.1.

\`\`\`sh
git clone https://github.com/Deepraj-dev/react-agent-runtime.git
cd react-agent-runtime
pnpm install --frozen-lockfile
pnpm dev
\`\`\`

Open http://localhost:3000 to view the site and run the playground.

## Run the mock agent

The mock agent uses a fixed response and requires no API key. In a workspace consumer, use the core API to subscribe and run it.
`;

function readSection(readme: string, title: string) {
  const parts = readme.split(/^## /m).slice(1);
  const part = parts.find(
    (candidate) => candidate.split("\n", 1)[0]?.trim() === title,
  );
  if (!part) throw new Error(`Missing README section: ${title}`);
  return part.slice(part.indexOf("\n")).trim();
}

export async function getDocBody(doc: DocPage): Promise<string> {
  if ("section" in doc) {
    const content = readSection(await readReadme(), doc.section);
    return doc.slug === "quickstart" ? `${quickstart}\n${content}` : content;
  }
  if (doc.file === "troubleshooting") return troubleshooting;
  if (doc.file === "migration") return migration;
  const contents = await readProjectFile(`docs/${doc.file}.md`);
  return contents.replace(/^# [^\n]+\n+/, "");
}

export function docsHref(href: string) {
  if (href.startsWith("#") || href.startsWith("../README.md#")) {
    const anchor = href.slice(href.indexOf("#") + 1);
    const doc = docPages.find(
      (candidate) =>
        "section" in candidate && sectionAnchor(candidate.section) === anchor,
    );
    return doc ? `/docs/${doc.slug}` : href;
  }
  if (href.startsWith("docs/")) return `${repository}/blob/main/${href}`;
  if (href === "examples/nextjs-assistant")
    return `${repository}/tree/main/${href}`;
  if (href.startsWith("adr/")) return `${repository}/blob/main/docs/${href}`;
  return href;
}

export const getSearchIndex = cache(async () => {
  return Promise.all(
    docGroups.flatMap(({ label, pages }) =>
      pages.map(async (doc: DocPage) => ({
        href: `/docs/${doc.slug}`,
        title: doc.title,
        category: label,
        text: `${doc.description} ${(await getDocBody(doc)).replace(/\s+/g, " ")}`,
      })),
    ),
  );
});
