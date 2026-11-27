import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Outcome } from "@powerloom/action-sdk/protocol";
import type { BuiltAction } from "./models/BuiltAction";

const BUNDLE_FILE = "bundle.js";
const SCHEMA_FILE = "schema.json";
const ERROR_FILE = "error.txt";

// Builds and their failures on disk, one folder per toolchain and build key.
export class BuildCache {
  constructor(private readonly folder: string) {}

  /** The build, or why it failed; null when the cache holds neither. A build counts before a failure. */
  async find(toolchainKey: string, buildKey: string): Promise<Outcome<BuiltAction> | null> {
    const entry = this.entryFolder(toolchainKey, buildKey);
    const built = await builtIn(entry);

    if (built !== null) {
      return { ok: true, value: built };
    }

    const error = await textOf(join(entry, ERROR_FILE));

    return error === null ? null : { ok: false, error };
  }

  /** Copies the build in and returns it as cached. */
  async store(toolchainKey: string, buildKey: string, built: BuiltAction): Promise<BuiltAction> {
    const entry = this.entryFolder(toolchainKey, buildKey);

    // The bundle is named first: a build counts as there only once its schema is.
    await publish(entry, [BUNDLE_FILE, SCHEMA_FILE], async (staging) => {
      await copyFile(built.bundlePath, join(staging, BUNDLE_FILE));
      await writeFile(join(staging, SCHEMA_FILE), JSON.stringify(built.inputSchema));
    });

    return { bundlePath: join(entry, BUNDLE_FILE), inputSchema: built.inputSchema };
  }

  async storeFailure(toolchainKey: string, buildKey: string, error: string): Promise<void> {
    await publish(this.entryFolder(toolchainKey, buildKey), [ERROR_FILE], (staging) => writeFile(join(staging, ERROR_FILE), error));
  }

  private entryFolder(toolchainKey: string, buildKey: string): string {
    return join(this.folder, toolchainKey, buildKey);
  }
}

// Filled aside and renamed into place, so that no load ever finds half a file. Only the staging folder is ever removed:
// the entry may be one another process has just published.
async function publish(entry: string, names: string[], fill: (staging: string) => Promise<void>): Promise<void> {
  await mkdir(dirname(entry), { recursive: true });

  const staging = await mkdtemp(join(dirname(entry), ".staging-"));

  try {
    await fill(staging);
    await moveIntoPlace(staging, entry, names);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function moveIntoPlace(staging: string, entry: string, names: string[]): Promise<void> {
  if (await renamed(staging, entry)) {
    return;
  }

  // Something is there already. A finished build stays; anything else gets these files beside what it holds.
  if ((await builtIn(entry)) !== null) {
    return;
  }

  await mkdir(entry, { recursive: true });

  for (const name of names) {
    await rename(join(staging, name), join(entry, name));
  }
}

async function renamed(from: string, to: string): Promise<boolean> {
  try {
    await rename(from, to);

    return true;
  } catch {
    return false;
  }
}

// Null unless the entry holds a whole build.
async function builtIn(entry: string): Promise<BuiltAction | null> {
  const bundlePath = join(entry, BUNDLE_FILE);

  try {
    const inputSchema = JSON.parse(await readFile(join(entry, SCHEMA_FILE), "utf8")) as Record<string, unknown>;

    await access(bundlePath);

    return { bundlePath, inputSchema };
  } catch {
    return null;
  }
}

async function textOf(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}
