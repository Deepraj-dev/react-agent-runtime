# ADR 0001 — Start with portable core and React bindings

Start with a dependency-free core and a React binding package. Keep the Next.js app at the edge of the dependency graph. Add state, streaming, and other capability packages when the roadmap reaches them and their boundaries are concrete.

This protects non-React consumers and keeps provider SDKs out of the base install. Adding workspaces incrementally means each new package needs an explicit dependency and export review.
