import { readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BuildWorkspace } from "./models/BuildWorkspace";

// Checks what really went into a bundle: every file its source map names is a checked module of the action or lies in
// one of the SDK's folders.
export async function sourcesProblem(
  { sourceMapPath, actionFolder }: Pick<BuildWorkspace, "sourceMapPath" | "actionFolder">,
  checkedFiles: string[],
  sdkFolders: string[],
): Promise<string | null> {
  const { sources } = JSON.parse(await readFile(sourceMapPath, "utf8")) as { sources: string[] };
  const checked = new Set(checkedFiles.map((path) => resolve(actionFolder, path)));
  const isTrusted = (file: string) => checked.has(file) || sdkFolders.some((folder) => isInside(folder, file));
  const files = await Promise.all(sources.map((source) => realFileOf(source, sourceMapPath)));
  const refused = sources.find((_, index) => !isTrusted(files[index]));

  if (refused === undefined) {
    return null;
  }

  return `The bundle holds code that is neither a checked module of the action nor the SDK: "${fromFolder(actionFolder, sourceMapPath, refused)}".`;
}

// Empty for a source that is no file, which nothing can vouch for. A source map names its sources as URLs ("%20").
async function realFileOf(source: string, sourceMapPath: string): Promise<string> {
  try {
    return await realpath(fileURLToPath(new URL(source, pathToFileURL(sourceMapPath))));
  } catch {
    return "";
  }
}

function fromFolder(actionFolder: string, sourceMapPath: string, source: string): string {
  return relative(actionFolder, resolve(dirname(sourceMapPath), source)).split(sep).join("/");
}

function isInside(folder: string, path: string): boolean {
  const way = relative(folder, path);

  return path !== "" && way !== "" && way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}
