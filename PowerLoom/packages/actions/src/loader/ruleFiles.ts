import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { packageFolder } from "@powerloom/core/src/packageFolder";
import type { ActionFile } from "./models/ActionFile";

const PACKAGE_SOURCES = join(packageFolder("@powerloom/actions"), "src");
const TEST_FILE = /\.test\.ts$|(^|\/)testing\//;

// The sources that decide what a build checks and how it runs Deno: this package's, without its tests.
export async function ruleFiles(folder = PACKAGE_SOURCES): Promise<ActionFile[]> {
  const entries = await readdir(folder, { recursive: true });
  const paths = entries.map((entry) => entry.split(sep).join("/")).filter((path) => path.endsWith(".ts") && !TEST_FILE.test(path));

  return Promise.all(paths.sort().map(async (path) => ({ path, content: await readFile(join(folder, path)) })));
}
