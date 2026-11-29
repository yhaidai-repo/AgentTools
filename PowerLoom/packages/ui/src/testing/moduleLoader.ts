import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const EXTENSIONS = [".tsx", ".ts"];

/** Runs a test's actual source files, replacing only the imports named in `ports`; relative imports are loaded the same
 *  way, so a port also reaches the files a loaded file imports. */
export function loadModule(file: URL | string, ports: Record<string, unknown>): Record<string, any> {
  const path = typeof file === "string" ? file : fileURLToPath(file);
  const compilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true };
  const javascript = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions }).outputText;
  const module = { exports: {} };
  const load = (id: string) => id in ports ? ports[id] : importedBy(path, id, ports);

  vm.runInNewContext(javascript, { module, exports: module.exports, require: load, process: { env: {} }, FormData, File, Buffer, console, setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args), clearTimeout: (timer: Parameters<typeof clearTimeout>[0]) => clearTimeout(timer) }, { filename: path });

  return module.exports;
}

function importedBy(importer: string, id: string, ports: Record<string, unknown>): unknown {
  if (!id.startsWith(".")) {
    return require(id);
  }

  const target = resolve(dirname(importer), id);
  const found = EXTENSIONS.map((extension) => target + extension).find((path) => existsSync(path));

  return loadModule(found ?? target, ports);
}
