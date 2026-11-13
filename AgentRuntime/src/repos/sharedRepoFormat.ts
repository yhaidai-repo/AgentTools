import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Throws for a clone whose refs are stored as reftable (git 2.45+): the sandbox image's git cannot read them. The config is read as a plain file,
 *  so no repo is looked up and nothing named in it runs. */
export async function refuseReftable(commonDir: string): Promise<void> {
  if ((await configValue(commonDir, "extensions.refstorage")) === "reftable") {
    throw new Error("This repo stores its refs in the reftable format, which the sandbox's git cannot read: it is not supported in a sandbox yet.");
  }
}

/** The clone's object format (`sha256`), which a git dir made next to it must share; null for the usual sha1. */
export async function objectFormatOf(commonDir: string): Promise<string | null> {
  return (await configValue(commonDir, "extensions.objectformat")) || null;
}

async function configValue(commonDir: string, key: string): Promise<string> {
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };

  return run("git", ["config", "--file", join(commonDir, "config"), "--get", key], { cwd: tmpdir(), env }).then((result) => result.stdout.trim(), () => "");
}
