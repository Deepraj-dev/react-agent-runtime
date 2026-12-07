import type { ComponentType, ReactNode } from "react";
import { z } from "zod";

export type ComponentProps = Readonly<Record<string, unknown>>;
type RenderingComponent = ComponentType<
  ComponentProps & { children?: ReactNode }
>;

export interface UiComponentDefinition<
  Props extends z.ZodType<ComponentProps>,
> {
  readonly component: ComponentType<z.output<Props> & { children?: ReactNode }>;
  readonly props: Props;
  readonly description: string;
  readonly acceptsChildren?: boolean;
}

export interface UiComponentDescriptor {
  readonly id: string;
  readonly description: string;
  readonly acceptsChildren: boolean;
  readonly propsSchema: ReturnType<z.ZodType["toJSONSchema"]>;
}

export interface UiComponent {
  readonly component: RenderingComponent;
  readonly schema: z.ZodType<ComponentProps>;
  readonly metadata: Omit<UiComponentDescriptor, "id">;
}

export interface UiRegistry {
  get(id: string): UiComponent | undefined;
  list(): readonly UiComponentDescriptor[];
}

export function defineUiComponent<Props extends z.ZodType<ComponentProps>>(
  definition: UiComponentDefinition<Props>,
): UiComponent {
  const {
    component,
    props: schema,
    description,
    acceptsChildren = false,
  } = definition;
  if (typeof component === "string") {
    throw new TypeError("Register a React component rather than a tag name.");
  }

  return Object.freeze({
    // The document parser validates the props against this schema before rendering.
    component: component as unknown as RenderingComponent,
    schema,
    metadata: Object.freeze({
      description,
      acceptsChildren,
      propsSchema: z.toJSONSchema(schema, { io: "input", target: "draft-7" }),
    }),
  });
}

export function createUiRegistry(
  components: Readonly<Record<string, UiComponent>>,
): UiRegistry {
  const entries = new Map(
    Object.entries(components).map(([id, definition]) => {
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id))
        throw new TypeError("Invalid component ID.");
      return [
        id,
        Object.freeze({
          component: definition.component,
          schema: definition.schema,
          metadata: Object.freeze(structuredClone(definition.metadata)),
        }),
      ];
    }),
  );

  return Object.freeze({
    get: (id: string) => entries.get(id),
    list: () =>
      [...entries].map(([id, entry]) => ({
        id,
        ...structuredClone(entry.metadata),
      })),
  });
}
