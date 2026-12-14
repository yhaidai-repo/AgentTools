import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

// Libraries a service must not load while it starts: each costs memory, and the first function that needs it loads it.
const DEFERRED_LIBRARIES = [
  "typescript",
  "mongodb",
  "bson",
  "mssql",
  "tedious",
  "@azure/service-bus",
  "rhea",
  "@azure/identity",
  "@azure/msal-node",
  "mammoth",
  "jszip",
  "pngjs",
  "@anthropic-ai/claude-agent-sdk",
];

const STATIC_IMPORT = /^import (?!type )[^;]*?from "([^"]+)";/gm;

/**
 * The deferred libraries that get loaded by importing what a service's entry file imports statically, without running it.
 * The imports are read from the entry, so a new one is covered without a change here. `importFrom` must be an `import()`
 * written in the entry's own folder, so that relative imports resolve as they do in the entry.
 */
export async function deferredLibrariesLoadedBy(entry: URL, importFrom: (specifier: string) => Promise<unknown>): Promise<string[]> {
  const specifiers = await staticImportsOf(entry);
  const resolved = recordResolvedUrls();

  for (const specifier of specifiers) {
    await importFrom(specifier);
  }

  return DEFERRED_LIBRARIES.filter((library) => resolved.some((url) => url.includes(`/node_modules/${library}/`)));
}

async function staticImportsOf(entry: URL): Promise<string[]> {
  const source = await readFile(entry, "utf8");
  const specifiers = [...source.matchAll(STATIC_IMPORT)].map((match) => match[1]);

  if (specifiers.length === 0) {
    throw new Error(`No static import found in ${entry.href}.`);
  }

  return specifiers;
}

// Filled as modules resolve from here on, by import and by require alike.
function recordResolvedUrls(): string[] {
  const urls: string[] = [];

  registerHooks({
    resolve(specifier, context, nextResolve) {
      const result = nextResolve(specifier, context);

      urls.push(result.url);

      return result;
    },
  });

  return urls;
}
