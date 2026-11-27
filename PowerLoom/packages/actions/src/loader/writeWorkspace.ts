import { mkdir, realpath, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { SDK_SPECIFIER } from "./constants";
import type { ActionFile } from "./models/ActionFile";
import type { BuildWorkspace } from "./models/BuildWorkspace";
import type { TrustedSdk } from "./models/TrustedSdk";

// The bundler would read these and follow their "extends" to files outside the copy.
const BUNDLER_CONFIG = /(^|\/)[tj]sconfig\.json$/i;

// A copy of the action beside a generated deno.json: a deno.json of the action's or the vault's has no say in the build.
export async function writeWorkspace(folder: string, files: ActionFile[], entry: string, sdk: TrustedSdk): Promise<BuildWorkspace> {
  const workspace = workspaceAt(await realpath(folder), entry);
  const copied = files.filter((file) => !BUNDLER_CONFIG.test(file.path));

  await Promise.all(copied.map((file) => writeCopy(workspace.actionFolder, file)));
  await writeFile(join(workspace.root, "deno.json"), denoConfig(sdk));

  return workspace;
}

function workspaceAt(root: string, entry: string): BuildWorkspace {
  const bundlePath = join(root, "out", "bundle.js");

  return {
    root,
    actionFolder: join(root, "action"),
    entry: `action/${entry}`,
    denoFlags: ["--config", join(root, "deno.json"), "--no-remote", "--deny-import", "--no-lock"],
    bundlePath,
    sourceMapPath: `${bundlePath}.map`,
  };
}

async function writeCopy(folder: string, file: ActionFile): Promise<void> {
  const path = join(folder, file.path);

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, file.content);
}

// "manual": zod, which the SDK imports, is taken from the installed node_modules and nothing is downloaded for it.
function denoConfig(sdk: TrustedSdk): string {
  return JSON.stringify({ imports: { [SDK_SPECIFIER]: sdk.entryUrl }, nodeModulesDir: "manual" });
}
