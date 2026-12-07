import { Buffer } from "node:buffer";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { rolldown } from "rolldown";

export async function measureBundles() {
  const packages = [
    "core",
    "state",
    "react",
    "streaming",
    "tools",
    "workflow",
    "ai-sdk",
    "generative-ui/react",
    "devtools/react",
  ];
  const sizes = [];
  for (const name of packages) {
    const input = fileURLToPath(
      import.meta.resolve(`@react-agent-runtime/${name}`),
    );
    const bundle = await rolldown({
      input,
      platform: "neutral",
      external: (id) =>
        !id.startsWith("@react-agent-runtime/") &&
        !id.startsWith(".") &&
        !isAbsolute(id),
    });
    try {
      const { output } = await bundle.generate({
        format: "esm",
        minify: true,
        sourcemap: false,
      });
      const chunks = output.filter(({ type }) => type === "chunk");
      sizes.push({
        entry: name,
        minifiedBytes: chunks.reduce(
          (size, { code }) => size + Buffer.byteLength(code),
          0,
        ),
        gzipBytes: chunks.reduce(
          (size, { code }) => size + gzipSync(code).length,
          0,
        ),
      });
    } finally {
      await bundle.close();
    }
  }
  return sizes;
}
