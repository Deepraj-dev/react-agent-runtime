import type { Metadata } from "next";
import { Playground } from "./playground";

export const metadata: Metadata = {
  title: "Playground",
  description:
    "Try React Agent Runtime with local mock agents, streaming, retrieval, workflow checkpoints, approvals, and DevTools.",
};

export default function PlaygroundPage() {
  return <Playground />;
}
