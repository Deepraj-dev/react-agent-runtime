# ADR 0002 — Compile ESM packages with TypeScript

Use pnpm workspaces and Turborepo. The TypeScript compiler emits native ESM, declarations, and source maps. Individual export paths and a React peer dependency preserve consumer control. The build smoke tests resolve real package exports through workspace links.

This preserves the React client directive and gives the starter packages a build without a bundler-specific transform. Reconsider a library bundler when output needs such as multiple formats or package-specific transforms justify one. Vitest verifies the compiled package imports, ESLint checks source, and Prettier checks formatting.
