import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { RUNTIME_FOLDERS, sourceFiles, withoutComments } from "./scanDirectWrites";

// A raw call: `fetch(`, `fetcher(`, `somethingFetcher(`, `fetchFn(` or `.fetcher(` / `.fetchFn(`. A call through withServiceToken(...)(...) or
// createPowerLoomClient has no such name right before its parenthesis, so it is never matched.
const RAW_CALL = /(?<![\w.])(?:fetch|\w*[fF]etcher|fetchFn)\s*\(|\.(?:fetcher|fetchFn)\s*\(/g;
// Something that names PowerLoom's API: an /api/ path, or the URL variables the callers keep it in.
const API_TARGET = /\/api\/|\b(?:powerloomUrl|POWERLOOM_URL|baseUrl|apiUrl)\b/;
const GET_METHOD = /\bmethod\s*:\s*["'`]GET["'`]/;
const METHOD = /\bmethod\b/;


// The raw non-GET calls to PowerLoom's API in one source (comments removed): the API refuses a write without the service token, so each
// must be wrapped in withServiceToken or made by the generated client. A call with a `method` other than a literal GET counts as a write.
export function rawPowerLoomWritesIn(source: string): string[] {
  return [...source.matchAll(RAW_CALL)]
    .map((match) => callText(source, match.index + match[0].length))
    .filter((call) => API_TARGET.test(call) && METHOD.test(call) && !GET_METHOD.test(call));
}

// The text of a call's arguments: from just after its opening parenthesis to the matching closing one.
function callText(source: string, start: number): string {
  let depth = 1;
  let end = start;

  while (end < source.length && depth > 0) {
    depth += source[end] === "(" ? 1 : source[end] === ")" ? -1 : 0;
    end++;
  }

  return source.slice(start, end);
}

export function scanRawPowerLoomCalls(root: string): string[] {
  return RUNTIME_FOLDERS.flatMap((folder) => (existsSync(join(root, folder)) ? sourceFiles(join(root, folder)) : []))
    .flatMap((file) => rawPowerLoomWritesIn(withoutComments(readFileSync(file, "utf8"))).map((call) => `${relative(root, file).replaceAll("\\", "/")}: ${call.slice(0, 80).replace(/\s+/g, " ")}`))
    .sort();
}
