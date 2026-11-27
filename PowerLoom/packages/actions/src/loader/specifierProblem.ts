import { IMPORTABLE_FILE, SDK_SPECIFIER } from "./constants";

const FOLDER = "file:///action/";

// Why the file at `path` may not import this, or null.
export function specifierProblem(specifier: string, path: string): string | null {
  if (specifier === SDK_SPECIFIER || isOwnFile(specifier, path)) {
    return null;
  }

  return `imports "${specifier}": an action imports only "${SDK_SPECIFIER}" and its own files, by a relative path with the extension.`;
}

// Resolved as a URL, as Deno does it: "%2e%2e" leads out of a folder just as ".." does.
function isOwnFile(specifier: string, path: string): boolean {
  if (!/^\.\.?\//.test(specifier)) {
    return false;
  }

  const importer = new URL(path.split("/").map(encodeURIComponent).join("/"), FOLDER);
  const target = new URL(specifier, importer);

  return target.href.startsWith(FOLDER) && target.search === "" && target.hash === "" && IMPORTABLE_FILE.test(target.pathname);
}
