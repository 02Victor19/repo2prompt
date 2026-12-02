(() => {
  "use strict";

  const sources = {
    "src/core/client.ts": `import { now } from "../utils/clock.js";
import type { OrbitEvent, OrbitOptions } from "../types.js";

type Listener = (event: OrbitEvent) => void;

export class OrbitClient {
  private readonly history: OrbitEvent[] = [];
  private readonly listeners = new Set<Listener>();

  constructor(private readonly options: OrbitOptions) {}

  emit(name: string, data: unknown = null): OrbitEvent {
    const event: OrbitEvent = Object.freeze({
      name,
      data,
      scope: this.options.scope,
      timestamp: now(),
    });

    this.history.push(event);
    if (this.history.length > this.options.historyLimit) {
      this.history.shift();
    }
    for (const listener of this.listeners) listener(event);
    return event;
  }

  recent(): readonly OrbitEvent[] {
    return this.history.slice();
  }

  onEvent(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}
`,
    "src/core/config.ts": `import type { OrbitOptions } from "../types.js";

export const defaults: Readonly<OrbitOptions> = {
  scope: "workspace",
  historyLimit: 100,
};

export function resolveConfig(options: Partial<OrbitOptions>): OrbitOptions {
  const scope = options.scope?.trim() || defaults.scope;
  const limit = options.historyLimit ?? defaults.historyLimit;

  if (!Number.isInteger(limit) || limit < 0) {
    throw new RangeError("historyLimit must be a non-negative integer");
  }
  return { scope, historyLimit: limit };
}
`,
    "src/utils/clock.ts": `/**
 * Return an ISO timestamp suitable for logs and event snapshots.
 */
export function now(): string {
  return new Date().toISOString();
}
`,
    "src/index.ts": `/**
 * Orbit Kit — a lightweight event client for local tools.
 */
import { OrbitClient } from "./core/client.js";
import { resolveConfig } from "./core/config.js";
import type { OrbitOptions } from "./types.js";

export type { OrbitEvent, OrbitOptions } from "./types.js";
export { OrbitClient } from "./core/client.js";

/**
 * Create a client with its own listeners and event history.
 */
export function createOrbit(
  options: Partial<OrbitOptions> = {},
): OrbitClient {
  const config = resolveConfig(options);
  return new OrbitClient(config);
}

// The shared client retains the latest workspace events.
export const orbit = createOrbit({
  scope: "workspace",
  historyLimit: 100,
});

/**
 * Record a named event on the shared client.
 */
export function track(name: string, data?: unknown) {
  return orbit.emit(name, data);
}
`,
    "src/types.ts": `export interface OrbitOptions {
  scope: string;
  historyLimit: number;
}

export interface OrbitEvent {
  readonly name: string;
  readonly data: unknown;
  readonly scope: string;
  readonly timestamp: string;
}
`,
    "tests/client.test.ts": `import { describe, expect, it } from "vitest";
import { createOrbit } from "../src/index.js";

describe("OrbitClient", () => {
  it("retains the most recent events within the configured limit", () => {
    const client = createOrbit({ historyLimit: 2 });
    for (const name of ["open", "edit", "save"]) client.emit(name);
    expect(client.recent().map(event => event.name)).toEqual(["edit", "save"]);
  });

  it("can unsubscribe from future events", () => {
    const client = createOrbit();
    const names: string[] = [];
    const unsubscribe = client.onEvent(event => names.push(event.name));
    client.emit("open");
    unsubscribe();
    client.emit("close");
    expect(names).toEqual(["open"]);
  });
});
`,
    ".gitignore": `node_modules/
dist/
coverage/
*.log
`,
    "LICENSE": `MIT License

Copyright (c) Orbit Kit contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`,
    "package.json": JSON.stringify({
      name: "orbit-kit",
      version: "0.1.0",
      private: true,
      type: "module",
      exports: "./dist/index.js",
      types: "./dist/index.d.ts",
      scripts: { build: "tsc", test: "vitest run" },
      devDependencies: { typescript: "^5.6.0", vitest: "^2.1.0" },
    }, null, 2) + "\n",
    "README.md": [
      "# Orbit Kit",
      "",
      "A small TypeScript event client for browser tools and local scripts.",
      "Each client owns its listeners and a bounded in-memory event history.",
      "",
      "## Example",
      "",
      "```ts",
      'import { createOrbit } from "orbit-kit";',
      "",
      'const client = createOrbit({ scope: "editor", historyLimit: 25 });',
      "const unsubscribe = client.onEvent(event => console.log(event.name));",
      'client.emit("file.open", { path: "src/index.ts" });',
      "unsubscribe();",
      "```",
      "",
      "Call `recent()` to inspect a snapshot, ordered from oldest to newest.",
      "A history limit of zero still delivers events to registered listeners.",
      "",
    ].join("\n"),
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        declaration: true,
        rootDir: "src",
        outDir: "dist",
      },
      include: ["src"],
    }, null, 2) + "\n",
  };

  // Reproducible, synthetic data for exploring sampling and the research presets.
  sources["experiments/metrics.csv"] = [
    "run,listeners,events,elapsed_ms",
    ...Array.from({length: 72}, (_, i) => {
      const listeners = [1, 4, 16][i % 3];
      const elapsed = (5.4 + listeners * 0.4 + Math.sin(i) * 0.5).toFixed(2);
      return [i + 1, listeners, 1000, elapsed].join(",");
    }),
  ].join("\n") + "\n";
  sources["experiments/logs/run.log"] = Array.from({length: 128}, (_, i) => {
    const sequence = String(i + 1).padStart(3, "0");
    if (i === 0) return sequence + " INFO log owner: research@example.org";
    if (i === 60) return sequence + " Warning slow listener exceeded the target latency";
    if (i === 91) return sequence + " Error writing snapshot to /home/researcher/orbit/run.json";
    if (i === 92) return sequence + " INFO continuing with the in-memory event buffer";
    return sequence + " INFO event batch " + (i + 1) + " dispatched";
  }).join("\n") + "\n";
  sources["experiments/paper/main.tex"] = [
    "\\documentclass{article}", "\\begin{document}",
    "\\title{Event Dispatch Timing}", "\\maketitle",
    "\\input{sections/results}", "\\bibliographystyle{plain}", "\\bibliography{references}",
    "\\end{document}", "",
  ].join("\n");
  sources["experiments/paper/sections/results.tex"] =
    "\\section{Results}\nWe recorded elapsed time for 1,000 events with three listener counts. " +
    "The accompanying table contains synthetic measurements for demonstrating the workflow~\\cite{orbit-fixture}.\n";
  sources["experiments/paper/references.bib"] =
    "@misc{orbit-fixture,\n  title = {Orbit Kit synthetic dispatch fixture},\n  author = {{Orbit Kit}},\n  note = {Built-in example dataset}\n}\n";

  const files = Object.entries(sources).map(([path, text]) => ({
    path, text, excluded: false, size: new Blob([text]).size,
  }));
  for (const path of [".git", "node_modules"]) {
    files.push({
      path, kind: "directory", text: "", excluded: true,
      reason: "默认排除目录", size: 0,
    });
  }

  window.RepoDemo = {
    name: "orbit-kit",
    files,
    active: "src/index.ts",
    selected: [
      "src/index.ts", "src/core/config.ts", "README.md",
      "experiments/metrics.csv", "experiments/logs/run.log", "experiments/paper/main.tex",
    ],
  };
})();
