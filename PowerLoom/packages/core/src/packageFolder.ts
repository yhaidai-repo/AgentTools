import { createRequire } from "node:module";
import { dirname } from "node:path";

// A bundled service runs from its dist/ folder, so a package's own files (prompts, name lists, sources) are found through
// the package's installed location, not next to the running code. Not in the package index: Next's builds (web, flow,
// config) refuse a resolve of a computed name, and they need none of these files.
export function packageFolder(packageName: string): string {
  return dirname(createRequire(import.meta.url).resolve(`${packageName}/package.json`));
}
