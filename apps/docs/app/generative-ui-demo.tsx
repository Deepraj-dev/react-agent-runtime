"use client";

import {
  applyUiUpdate,
  createUiRegistry,
  defineUiComponent,
  parseUiDocument,
} from "@react-agent-runtime/generative-ui";
import type { UiTree } from "@react-agent-runtime/generative-ui";
import { UiRenderer } from "@react-agent-runtime/generative-ui/react";
import { useState } from "react";
import type { ReactNode } from "react";
import { z } from "zod";
import styles from "./generative-ui-demo.module.css";

const metricProps = z.strictObject({
  label: z.string().max(50),
  value: z.string().max(24),
  detail: z.string().max(80),
});
const tableProps = z.strictObject({
  caption: z.string().max(60),
  rows: z
    .array(
      z.strictObject({
        service: z.string().max(40),
        status: z.enum(["Operational", "Degraded"]),
      }),
    )
    .max(10),
});

const registry = createUiRegistry({
  stack: defineUiComponent({
    description: "A responsive group of dashboard items",
    props: z.strictObject({}),
    acceptsChildren: true,
    component: ({ children }: { children?: ReactNode }) => (
      <div className={styles.grid}>{children}</div>
    ),
  }),
  metric: defineUiComponent({
    description: "A labeled metric and its observation period",
    props: metricProps,
    component: ({ label, value, detail }) => (
      <article className={styles.card}>
        <h3>{label}</h3>
        <p className={styles.value}>{value}</p>
        <p className={styles.detail}>{detail}</p>
      </article>
    ),
  }),
  serviceTable: defineUiComponent({
    description: "Service names and current operating status",
    props: tableProps,
    component: ({ caption, rows }) => (
      <table className={styles.table}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Service</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ service, status }, index) => (
            <tr key={`${service}-${index}`}>
              <th scope="row">{service}</th>
              <td>{status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ),
  }),
});

const fixture: UiTree = {
  version: 1,
  root: {
    id: "monitor",
    component: "stack",
    children: [
      {
        id: "latency",
        component: "metric",
        props: {
          label: "API latency",
          value: "182 ms",
          detail: "95th percentile today",
        },
      },
      {
        id: "success",
        component: "metric",
        props: {
          label: "Success rate",
          value: "99.9%",
          detail: "Requests in the last hour",
        },
      },
      {
        id: "services",
        component: "serviceTable",
        props: {
          caption: "Service status",
          rows: [
            { service: "API", status: "Operational" },
            { service: "Queue", status: "Degraded" },
          ],
        },
      },
    ],
  },
};

export function GenerativeUiDemo() {
  const [document, setDocument] = useState(() =>
    parseUiDocument(fixture, registry),
  );
  const updated = document.revision > 0;

  function applyExampleUpdate() {
    setDocument((current) =>
      current.revision > 0
        ? current
        : applyUiUpdate(current, {
            version: 1,
            baseRevision: current.revision,
            targetId: "latency",
            replacement: {
              id: "latency",
              component: "metric",
              props: {
                label: "API latency",
                value: "146 ms",
                detail: "95th percentile after recovery",
              },
            },
          }),
    );
  }

  return (
    <section className={styles.demo} aria-labelledby="generated-ui-heading">
      <h2 id="generated-ui-heading">Generative UI demo</h2>
      <p>Preview a dashboard rendered from a structured mock response.</p>
      <UiRenderer document={document} />
      <div className={styles.actions}>
        <button
          className="button button-primary"
          type="button"
          onClick={applyExampleUpdate}
          disabled={updated}
        >
          Apply mock update
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setDocument(parseUiDocument(fixture, registry))}
          disabled={!updated}
        >
          Reset demo
        </button>
        <span role="status">
          {updated ? "API latency updated to 146 ms." : ""}
        </span>
      </div>
    </section>
  );
}
