import { z } from "zod";
import type { ComponentProps, UiComponent, UiRegistry } from "./registry.js";

export const uiVersion = 1;

export type UiErrorCode =
  "structure" | "component" | "props" | "limit" | "revision";

export class UiValidationError extends Error {
  override readonly name = "UiValidationError";

  constructor(
    readonly code: UiErrorCode,
    readonly path: string,
    message: string,
  ) {
    super(message);
  }
}

export interface UiParseOptions {
  readonly maxNodes?: number;
  readonly maxDepth?: number;
  readonly allowedComponents?: readonly string[];
}

export interface UiNode {
  readonly id: string;
  readonly component: string;
  readonly props?: ComponentProps;
  readonly children?: readonly UiNode[];
}

export interface UiTree {
  readonly version: typeof uiVersion;
  readonly root: UiNode;
}

export interface UiUpdate {
  readonly version: typeof uiVersion;
  readonly baseRevision: number;
  readonly targetId: string;
  readonly replacement: UiNode;
}

interface ParseContext {
  readonly registry: UiRegistry;
  readonly maxNodes: number;
  readonly maxDepth: number;
  readonly allowed: ReadonlySet<string> | undefined;
}

export interface ValidatedNode {
  readonly id: string;
  readonly component: UiComponent["component"];
  readonly props: ComponentProps;
  readonly children: readonly ValidatedNode[];
}

declare const validatedDocument: unique symbol;
const documents = new WeakMap<UiDocument, ParseContext>();

export interface UiDocument {
  readonly version: typeof uiVersion;
  readonly revision: number;
  readonly root: ValidatedNode;
  readonly [validatedDocument]: true;
}

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const nodeSchema = z.strictObject({
  id,
  component: id,
  props: z.unknown().optional(),
  children: z.unknown().optional(),
});
const documentSchema = z.strictObject({
  version: z.literal(uiVersion),
  root: z.unknown(),
});
const updateSchema = z.strictObject({
  version: z.literal(uiVersion),
  baseRevision: z.number().int().nonnegative(),
  targetId: id,
  replacement: z.unknown(),
});

const reserved = new Set([
  "key",
  "ref",
  "children",
  "dangerouslySetInnerHTML",
  "__proto__",
  "prototype",
  "constructor",
]);

function limit(value: number, name: string, max: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new RangeError(`${name} must be an integer from 1 to ${max}.`);
  }
  return value;
}

function readData(
  input: object,
  key: PropertyKey,
  code: UiErrorCode,
  path: string,
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (!descriptor?.enumerable || !("value" in descriptor)) {
    throw new UiValidationError(
      code,
      path,
      "Expected an enumerable data field.",
    );
  }
  return descriptor.value;
}

function wireRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new UiValidationError(
      "structure",
      path,
      "Expected a plain UI record.",
    );
  }

  const prototype = Object.getPrototypeOf(value);
  const keys = Reflect.ownKeys(value);
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    keys.length > 4
  ) {
    throw new UiValidationError(
      "structure",
      path,
      "Expected a plain UI record with known fields.",
    );
  }

  return Object.fromEntries(
    keys.map((key) => {
      if (typeof key !== "string" || key === "__proto__") {
        throw new UiValidationError(
          "structure",
          path,
          "Invalid UI record field.",
        );
      }
      return [key, readData(value, key, "structure", path)];
    }),
  );
}

function copyProps(value: unknown, path: string): ComponentProps {
  let entriesRemaining = 400;
  let textRemaining = 32_768;

  function visit(input: unknown, depth: number): unknown {
    if (--entriesRemaining < 0 || depth > 10) {
      throw new UiValidationError(
        "limit",
        path,
        "Component props exceed the size limit.",
      );
    }
    if (typeof input === "string") {
      textRemaining -= input.length;
      if (textRemaining < 0)
        throw new UiValidationError(
          "limit",
          path,
          "Component text exceeds the size limit.",
        );
      return input;
    }
    if (
      input === null ||
      typeof input === "boolean" ||
      (typeof input === "number" && Number.isFinite(input))
    ) {
      return input;
    }
    if (typeof input !== "object")
      throw new UiValidationError("props", path, "Props must be JSON data.");

    if (Array.isArray(input)) {
      if (
        input.length > entriesRemaining ||
        Reflect.ownKeys(input).length !== input.length + 1
      ) {
        throw new UiValidationError(
          "props",
          path,
          "Props arrays must be bounded and dense.",
        );
      }
      return Object.freeze(
        Array.from({ length: input.length }, (_, index) =>
          visit(readData(input, index, "props", path), depth + 1),
        ),
      );
    }

    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new UiValidationError(
        "props",
        path,
        "Props must use plain objects.",
      );
    }
    const keys = Reflect.ownKeys(input);
    if (keys.length > entriesRemaining) {
      throw new UiValidationError(
        "limit",
        path,
        "Component props exceed the size limit.",
      );
    }
    return Object.freeze(
      Object.fromEntries(
        keys.map((key) => {
          if (
            typeof key !== "string" ||
            reserved.has(key) ||
            /^on/i.test(key)
          ) {
            throw new UiValidationError(
              "props",
              path,
              "Props contain a reserved field.",
            );
          }
          textRemaining -= key.length;
          if (textRemaining < 0)
            throw new UiValidationError(
              "limit",
              path,
              "Component text exceeds the size limit.",
            );
          return [key, visit(readData(input, key, "props", path), depth + 1)];
        }),
      ),
    );
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new UiValidationError(
      "props",
      path,
      "Component props must be a JSON object.",
    );
  }
  return visit(value, 0) as ComponentProps;
}

function parseNode(
  input: unknown,
  context: ParseContext,
  initialPath: string,
): ValidatedNode {
  let nodes = 0;

  function visit(value: unknown, path: string, depth: number): ValidatedNode {
    if (++nodes > context.maxNodes || depth > context.maxDepth) {
      throw new UiValidationError(
        "limit",
        path,
        "UI tree exceeds its size or depth limit.",
      );
    }
    const parsed = nodeSchema.safeParse(wireRecord(value, path));
    if (!parsed.success)
      throw new UiValidationError("structure", path, "Invalid UI node.");

    const { id, component, props, children = [] } = parsed.data;
    if (!Array.isArray(children))
      throw new UiValidationError(
        "structure",
        path,
        "UI children must be an array.",
      );
    if (children.length > context.maxNodes - nodes) {
      throw new UiValidationError(
        "limit",
        path,
        "UI tree exceeds its node limit.",
      );
    }
    const definition = context.registry.get(component);
    if (!definition || (context.allowed && !context.allowed.has(component))) {
      throw new UiValidationError(
        "component",
        path,
        "Component is unavailable for this document.",
      );
    }
    if (children.length && !definition.metadata.acceptsChildren) {
      throw new UiValidationError(
        "structure",
        path,
        "This component does not accept child nodes.",
      );
    }

    const propPath = `${path}.props`;
    const safeInput = copyProps(props === undefined ? {} : props, propPath);
    let validatedProps: ComponentProps;
    try {
      const result = definition.schema.safeParse(safeInput);
      if (!result.success) throw new Error("invalid props");
      validatedProps = result.data;
    } catch {
      throw new UiValidationError(
        "props",
        propPath,
        "Component props did not match the registered schema.",
      );
    }

    return Object.freeze({
      id,
      component: definition.component,
      props: copyProps(validatedProps, propPath),
      children: Object.freeze(
        Array.from({ length: children.length }, (_, index) => {
          const childPath = `${path}.children.${index}`;
          return visit(
            readData(children, index, "structure", childPath),
            childPath,
            depth + 1,
          );
        }),
      ),
    });
  }

  return visit(input, initialPath, 1);
}

function verifyTree(root: ValidatedNode, context: ParseContext): void {
  const ids = new Set<string>();

  function visit(node: ValidatedNode, path: string, depth: number) {
    if (ids.size >= context.maxNodes || depth > context.maxDepth) {
      throw new UiValidationError(
        "limit",
        path,
        "UI tree exceeds its size or depth limit.",
      );
    }
    if (ids.has(node.id))
      throw new UiValidationError(
        "structure",
        path,
        "UI node IDs must be unique.",
      );
    ids.add(node.id);
    node.children.forEach((child, index) =>
      visit(child, `${path}.children.${index}`, depth + 1),
    );
  }

  visit(root, "root", 1);
}

function makeDocument(
  root: ValidatedNode,
  revision: number,
  context: ParseContext,
): UiDocument {
  verifyTree(root, context);
  const document = Object.freeze({
    root,
    revision,
    version: uiVersion,
  }) as UiDocument;
  documents.set(document, context);
  return document;
}

export function parseUiDocument(
  input: unknown,
  registry: UiRegistry,
  options: UiParseOptions = {},
): UiDocument {
  const parsed = documentSchema.safeParse(wireRecord(input, "document"));
  if (!parsed.success)
    throw new UiValidationError(
      "structure",
      "document",
      "Invalid or unsupported UI document.",
    );
  const context: ParseContext = {
    registry,
    maxNodes: limit(options.maxNodes ?? 100, "maxNodes", 1000),
    maxDepth: limit(options.maxDepth ?? 12, "maxDepth", 32),
    allowed: options.allowedComponents && new Set(options.allowedComponents),
  };
  return makeDocument(parseNode(parsed.data.root, context, "root"), 0, context);
}

export function isUiDocument(value: unknown): value is UiDocument {
  return (
    typeof value === "object" &&
    value !== null &&
    documents.has(value as UiDocument)
  );
}

export function applyUiUpdate(
  document: UiDocument,
  input: unknown,
): UiDocument {
  const context = documents.get(document);
  if (!context)
    throw new UiValidationError(
      "structure",
      "document",
      "The UI document must be validated before it can be updated.",
    );
  const parsed = updateSchema.safeParse(wireRecord(input, "update"));
  if (!parsed.success)
    throw new UiValidationError("structure", "update", "Invalid UI update.");

  const { targetId, replacement, baseRevision } = parsed.data;
  if (baseRevision !== document.revision) {
    throw new UiValidationError(
      "revision",
      "update.baseRevision",
      "The UI update targets a different document revision.",
    );
  }

  const next = parseNode(replacement, context, "update.replacement");
  if (next.id !== targetId) {
    throw new UiValidationError(
      "structure",
      "update.replacement.id",
      "A replacement must retain its target node ID.",
    );
  }

  function replace(node: ValidatedNode): ValidatedNode {
    if (node.id === targetId) return next;
    const children = node.children.map(replace);
    return children.some((child, index) => child !== node.children[index])
      ? Object.freeze({ ...node, children: Object.freeze(children) })
      : node;
  }

  const root = replace(document.root);
  if (root === document.root)
    throw new UiValidationError(
      "structure",
      "update.targetId",
      "The target UI node was not found.",
    );
  return makeDocument(root, baseRevision + 1, context);
}
