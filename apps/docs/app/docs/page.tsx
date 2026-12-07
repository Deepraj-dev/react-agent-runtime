import type { Metadata } from "next";
import DocPage, { generateMetadata as getDocMetadata } from "./[slug]/page";

const params = Promise.resolve({ slug: "quickstart" });

export function generateMetadata(): Promise<Metadata> {
  return getDocMetadata({ params });
}

export default function DocsIndex() {
  return <DocPage params={params} />;
}
