import { realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { SDK_SPECIFIER } from "./constants";
import type { TrustedSdk } from "./models/TrustedSdk";

// Real paths, because Deno and esbuild name a module behind a link (a workspace package) by where it really is.
export async function trustedSdk(sdkEntry = installedSdkEntry()): Promise<TrustedSdk> {
  const entry = await realpath(sdkEntry);
  const zodPackage = createRequire(entry).resolve("zod/package.json");

  return {
    entryUrl: pathToFileURL(entry).href,
    sourceFolder: dirname(entry),
    zodFolder: await realpath(dirname(zodPackage)),
  };
}

function installedSdkEntry(): string {
  return createRequire(import.meta.url).resolve(SDK_SPECIFIER);
}
