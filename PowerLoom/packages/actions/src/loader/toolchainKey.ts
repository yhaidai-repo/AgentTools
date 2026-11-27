import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import ts from "typescript";
import { BUILD_RULES_VERSION } from "./constants";
import { filesHash } from "./filesHash";
import type { ActionFile } from "./models/ActionFile";
import type { TrustedSdk } from "./models/TrustedSdk";
import { readFolderFiles } from "./readFolderFiles";
import { ruleFiles } from "./ruleFiles";

// Changes with everything a build, or its failure, depends on besides the action's own files.
export async function toolchainKey(denoVersion: string, sdk: TrustedSdk, commandTimeoutSeconds: number): Promise<Outcome<string>> {
  const sources = await readFolderFiles(sdk.sourceFolder);

  if (!sources.ok) {
    return sources;
  }

  const parts = [
    ...under("sdk", sources.value),
    ...under("rules", await ruleFiles()),
    part("deno", denoVersion),
    part("typescript", ts.version),
    { path: "zod", content: await readFile(join(sdk.zodFolder, "package.json")) },
    part("rules-version", String(BUILD_RULES_VERSION)),
    // A command stopped at its limit is cached as a failure, which another limit may not give.
    part("command-timeout", String(commandTimeoutSeconds)),
  ];

  return { ok: true, value: filesHash(parts).slice(0, 16) };
}

function under(folder: string, files: ActionFile[]): ActionFile[] {
  return files.map((file) => ({ path: `${folder}/${file.path}`, content: file.content }));
}

function part(path: string, value: string): ActionFile {
  return { path, content: Buffer.from(value) };
}
