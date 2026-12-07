# ADR 0014 — Integrate host-owned state stores and form renderers

The optional Statelane adapter accepts the public store operations used by the runtime state interface. It delegates snapshots, equality-based selector subscriptions, and synchronous notification batching. A runtime transaction maps to one Statelane optimistic edit. Confirmation and rollback use the original handle, so overlapping writes follow Statelane's ordering guarantees.

The optional Form Studio adapter registers a React component with the existing generative UI registry. The host supplies Form Studio Kit's document parser, renderer, field registry, and submit callback. Generated props contain a version 1 document, which is checked by the generative UI property limits and Form Studio Kit's parser before rendering. The renderer retains its built-in field validation and submission lifecycle. The host chooses which forms and submission handlers to expose and enforces authorization at its action boundary.

The adapters accept public APIs from the host, so a base installation does not require either library. The host owns styling and imports the Form Studio Kit renderer stylesheet when using the default renderer.

Reparsing equivalent JSON preserves the form instance. Updating the form document remounts the renderer, which clears drafts and aborts a pending submission through Form Studio Kit's lifecycle.
