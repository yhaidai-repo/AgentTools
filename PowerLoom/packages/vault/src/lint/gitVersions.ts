import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { StagedFile } from "../models/StagedFile";

const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const run = promisify(execFile);

// The committed note; null when the vault is no git repo or HEAD has no such file.
export function headVersion(vaultRoot: string, path: string): Promise<string | null> {
  return git(vaultRoot, ["show", `HEAD:./${path}`]);
}

export function stagedVersion(vaultRoot: string, path: string): Promise<string | null> {
  return git(vaultRoot, ["show", `:./${path}`]);
}

// The vault's added, copied, modified and renamed files in the index; null when git can't list them.
export async function stagedFiles(vaultRoot: string): Promise<StagedFile[] | null> {
  // --relative: a vault may be a folder of a larger repo. -z: git quotes non-ASCII names otherwise.
  const output = await git(vaultRoot, ["diff", "--cached", "--name-status", "-z", "-M", "--diff-filter=ACMR", "--relative"]);

  return output === null ? null : parseNameStatus(output.split("\0").filter(Boolean));
}

// `M\0path\0`, and for a rename or copy `R100\0old\0new\0`.
function parseNameStatus(tokens: string[]): StagedFile[] {
  const files: StagedFile[] = [];
  let next = 0;

  while (next < tokens.length) {
    const pathCount = /^[RC]/.test(tokens[next]) ? 2 : 1;
    const paths = tokens.slice(next + 1, next + 1 + pathCount);

    files.push({ path: paths.at(-1)!, previousPath: paths[0] });
    next += 1 + pathCount;
  }

  return files;
}

async function git(folder: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await run("git", ["-C", folder, ...args], { maxBuffer: MAX_OUTPUT_BYTES, windowsHide: true });

    return stdout;
  } catch {
    return null;
  }
}
