import { readdir, readFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { ActionFile } from "./models/ActionFile";

const PACKAGE_SOURCES = dirname(dirname(fileURLToPath(import.meta.url)));
const TEST_FILE = /\.test\.ts$|(^|\/)testing\//;

// The sources that decide what a build checks and how it runs Deno: this package's, without its tests.
export async function ruleFiles(folder = PACKAGE_SOURCES): Promise<ActionFile[]> {
  const entries = await readdir(folder, { recursive: true });
  const paths = entries.map((entry) => entry.split(sep).join("/")).filter((path) => path.endsWith(".ts") && !TEST_FILE.test(path));

  return Promise.all(paths.sort().map(async (path) => ({ path, content: await readFile(join(folder, path)) })));
}
