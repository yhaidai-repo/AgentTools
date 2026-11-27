import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ActionLoader } from "../ActionLoader";
import { builtIns } from "./builtIns";
import { ECHO, echoManifest } from "./echoAction";
import type { VaultFixture } from "./models/VaultFixture";

// Shared by every test, so `deno bundle` downloads esbuild once.
export const TEST_DENO_CACHE = join(tmpdir(), "actions-loader-test-deno");

export async function vaultFixture(): Promise<VaultFixture> {
  const root = await mkdtemp(join(tmpdir(), "actions-loader-test-"));
  const vault = join(root, "vault");
  const options = { cacheFolder: join(root, "cache"), denoCache: TEST_DENO_CACHE };

  await mkdir(vault);

  return {
    root,
    vault,
    add: async (name, { manifest = {}, files = {} } = {}) => {
      const folder = join(vault, "actions", name);
      const all = { "main.ts": ECHO, "action.json": JSON.stringify({ ...echoManifest(name), ...manifest }), ...files };

      await Promise.all(Object.entries(all).map(([path, content]) => writeText(join(folder, path), content)));

      return folder;
    },
    loader: (changes = {}, lookup = builtIns()) => new ActionLoader(lookup, { ...options, ...changes }),
    load: (changes = {}) => new ActionLoader(builtIns(), { ...options, ...changes }).load(vault),
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}
