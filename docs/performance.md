# Runtime performance baseline

Measured on December 7, 2026 with Node.js 24.21.0 on an Apple M4 running macOS arm64. The benchmark ran two warmups and seven measured trials for each workload. Rates use the unrounded median.

```sh
pnpm benchmark
```

For JSON output, run `pnpm build` and then `node --expose-gc benchmarks/run.mjs --json`.

| Workload                                                        | Units per trial | Median (ms) | Slowest trial (ms) | Units per second |
| --------------------------------------------------------------- | --------------: | ----------: | -----------------: | ---------------: |
| State updates with one selector subscriber                      |          50,000 |       26.90 |              28.83 |        1,858,940 |
| Lifecycle events delivered across 1,000 sequential mock runs    |           3,000 |        0.90 |               1.13 |        3,334,723 |
| Concurrent mock runs held behind one shared barrier             |             512 |        0.66 |               3.30 |          774,097 |
| In-process stream frames delivered in order from reversed pairs |          20,000 |        5.28 |               5.82 |        3,786,385 |
| In-memory checkpointed workflow steps                           |             750 |        1.93 |               2.36 |          389,080 |

The React selector rendered once at mount, zero times across 250 unrelated runs, and once when the selected run completed. This count came from a jsdom harness. It measures React renders rather than browser painting.

A stopped DevTools recording with 5,000 metric entries retained a median **634,632 bytes** of Node.js heap. Each sample used garbage collection before allocation and again while holding the recording in memory. The result is an estimate from process heap usage.

## Bundle sizes

Rolldown minified the complete public entry point as ESM. These sizes include bundled workspace dependencies and exclude third-party packages such as React, Zod, and vendor SDKs. Gzip uses Node.js defaults.

| Entry point           | Minified bytes | Gzip bytes |
| --------------------- | -------------: | ---------: |
| `core`                |          1,990 |      1,073 |
| `state`               |          4,434 |      1,863 |
| `react`               |         12,342 |      4,639 |
| `streaming`           |          5,170 |      2,268 |
| `tools`               |          3,950 |      1,673 |
| `workflow`            |          4,210 |      1,649 |
| `ai-sdk`              |          3,346 |      1,389 |
| `generative-ui/react` |          1,186 |        610 |
| `devtools/react`      |         10,164 |      3,963 |

The workloads use synthetic inputs and in-memory processing. They establish a local baseline for comparing revisions under the same conditions. Live provider latency, network throughput, and production traffic require separate measurements.
