"use client";

import { defineUiComponent } from "@react-agent-runtime/generative-ui";
import type { UiComponent } from "@react-agent-runtime/generative-ui";
import { useMemo } from "react";
import type { ComponentType } from "react";
import { z } from "zod";

export interface FormStudioOptions<Document, Values, Context, Result> {
  readonly parseDocument: (
    input: unknown,
  ) =>
    | { readonly success: true; readonly document: Document }
    | { readonly success: false };
  readonly renderer: ComponentType<{
    document: Document;
    onSubmit: (values: Values, context: Context) => Result;
  }>;
  readonly onSubmit: (values: Values, context: Context) => Result;
}

const formProps = z.strictObject({
  document: z.strictObject({
    schemaVersion: z.literal(1),
    id: z.string(),
    title: z.string(),
    fields: z.array(z.json()),
    sections: z.array(z.json()).optional(),
  }),
});

export function defineFormStudioComponent<Document, Values, Context, Result>({
  parseDocument,
  renderer: FormRenderer,
  onSubmit,
}: FormStudioOptions<Document, Values, Context, Result>): UiComponent {
  // Form Studio Kit supplies context only when the renderer callback declares two parameters.
  const submit = (values: Values, context: Context) =>
    onSubmit(values, context);

  return defineUiComponent({
    description: "Collect input with a Form Studio Kit form document.",
    props: formProps.refine(({ document }) => parseDocument(document).success, {
      path: ["document"],
      message: "Invalid form document.",
    }),
    component: function GeneratedForm({ document }) {
      const { parsed, revision } = useMemo(() => {
        const revision = JSON.stringify(document, (_key, value: unknown) => {
          if (!value || typeof value !== "object" || Array.isArray(value))
            return value;
          return Object.fromEntries(
            Object.entries(value).sort(([left], [right]) =>
              left < right ? -1 : left > right ? 1 : 0,
            ),
          );
        });
        return { parsed: parseDocument(document), revision };
      }, [document]);
      if (!parsed.success) {
        return <p role="status">This form could not be displayed.</p>;
      }
      return (
        <FormRenderer
          key={revision}
          document={parsed.document}
          onSubmit={submit}
        />
      );
    },
  });
}
