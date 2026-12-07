"use client";

import { Component, memo } from "react";
import type { ReactNode } from "react";
import { isUiDocument } from "./document.js";
import type { UiDocument, ValidatedNode } from "./document.js";

type BoundaryProps = {
  node: ValidatedNode;
  fallback: ReactNode;
  children: ReactNode;
};
type BoundaryState = { node: ValidatedNode; failed: boolean };

class NodeBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { node: this.props.node, failed: false };

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): BoundaryState | null {
    return props.node === state.node
      ? null
      : { node: props.node, failed: false };
  }

  static getDerivedStateFromError(): Pick<BoundaryState, "failed"> {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface NodeProps {
  readonly node: ValidatedNode;
  readonly fallback: ReactNode;
}

const RenderNode = memo(function RenderUiNode({ node, fallback }: NodeProps) {
  const RegisteredComponent = node.component;
  return (
    <NodeBoundary node={node} fallback={fallback}>
      <RegisteredComponent {...node.props}>
        {node.children.map((child) => (
          <RenderNode key={child.id} node={child} fallback={fallback} />
        ))}
      </RegisteredComponent>
    </NodeBoundary>
  );
});

const defaultFallback = (
  <p role="status">This component could not be displayed.</p>
);

export interface UiRendererProps {
  readonly document: UiDocument;
  readonly fallback?: ReactNode;
}

export function UiRenderer({
  document,
  fallback = defaultFallback,
}: UiRendererProps) {
  if (!isUiDocument(document)) return <>{fallback}</>;
  return (
    <RenderNode
      key={document.root.id}
      node={document.root}
      fallback={fallback}
    />
  );
}
