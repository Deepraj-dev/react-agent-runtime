import { AgentDemo } from "./agent-demo";
import { GenerativeUiDemo } from "./generative-ui-demo";

export default function HomePage() {
  return (
    <main>
      <h1>React Agent Runtime</h1>
      <p>
        Open-source TypeScript infrastructure for building AI agents into React
        applications.
      </p>
      <AgentDemo />
      <GenerativeUiDemo />
    </main>
  );
}
