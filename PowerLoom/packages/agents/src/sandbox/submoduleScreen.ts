import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gitShellConfig } from "@agenttools/runtime";
import { containsSecret, isSecretFileName, MAX_SCANNED_BYTES } from "../secrets/secretPatterns";

const run = promisify(execFile);
const SYMLINK_MODE = "120000";
const BLOB_BATCH = 100;
const REMOVE_BATCH = 100;
const MAX_LISTING_BYTES = 64 * 1024 * 1024;

interface TreeFile {
  sha: string;
  size: number;
  path: string;
}

// The files of a submodule's commit that stay out of a sandbox copy: those that hold a secret by name or text, those too big to
// scan, and symbolic links (a link is never followed out of the repo). Read from the submodule's own git dir, offline.
export async function filesToLeaveOut(gitDir: string, commit: string): Promise<string[]> {
  const { left, scanned } = await listTree(gitDir, commit);
  const found = await scanContents(gitDir, scanned);

  return [...left, ...found].sort();
}

/** The commit itself when nothing is left out, else a tree of the commit without the left-out files (made in a throwaway index, so no checkout and no network). */
export async function screenedTree(gitDir: string, commit: string, leftOut: string[]): Promise<string> {
  if (leftOut.length === 0) {
    return commit;
  }

  const folder = await mkdtemp(join(tmpdir(), "screened-index-"));
  const env = { ...plainGitEnv(), GIT_INDEX_FILE: join(folder, "index") };

  try {
    await run("git", ["--git-dir", gitDir, "read-tree", commit], { env });

    for (let start = 0; start < leftOut.length; start += REMOVE_BATCH) {
      await run("git", ["--git-dir", gitDir, "update-index", "--force-remove", "--", ...leftOut.slice(start, start + REMOVE_BATCH)], { env });
    }

    return (await run("git", ["--git-dir", gitDir, "write-tree"], { env })).stdout.trim();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function listTree(gitDir: string, commit: string): Promise<{ left: string[]; scanned: TreeFile[] }> {
  const { stdout } = await run("git", ["--git-dir", gitDir, "ls-tree", "-r", "-l", "-z", commit], { env: plainGitEnv(), maxBuffer: MAX_LISTING_BYTES });
  const left: string[] = [];
  const scanned: TreeFile[] = [];

  for (const entry of stdout.split("\0").filter(Boolean)) {
    const [info, path] = entry.split("\t");
    const [mode, type, sha, size] = info.trim().split(/\s+/);

    if (type !== "blob") {
      continue;
    }

    if (mode === SYMLINK_MODE || isSecretFileName(path.slice(path.lastIndexOf("/") + 1)) || Number(size) > MAX_SCANNED_BYTES) {
      left.push(path);
    } else {
      scanned.push({ sha, size: Number(size), path });
    }
  }

  return { left, scanned };
}

async function scanContents(gitDir: string, files: TreeFile[]): Promise<string[]> {
  const found: string[] = [];

  for (let start = 0; start < files.length; start += BLOB_BATCH) {
    found.push(...(await secretsIn(gitDir, files.slice(start, start + BLOB_BATCH))));
  }

  return found;
}

// `git cat-file --batch`: for each sha a header line `<sha> blob <size>`, the bytes and a line break.
async function secretsIn(gitDir: string, files: TreeFile[]): Promise<string[]> {
  const output = await batchOutput(gitDir, files.map((file) => file.sha));
  const found: string[] = [];
  let offset = 0;

  for (const file of files) {
    const headerEnd = output.indexOf(0x0a, offset);
    const start = headerEnd + 1;
    const text = output.subarray(start, start + file.size).toString("latin1");

    if (containsSecret(text)) {
      found.push(file.path);
    }

    offset = start + file.size + 1;
  }

  return found;
}

function batchOutput(gitDir: string, shas: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const batch = spawn("git", ["--git-dir", gitDir, "cat-file", "--batch"], { stdio: ["pipe", "pipe", "pipe"], env: plainGitEnv() });
    const chunks: Buffer[] = [];

    batch.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    batch.on("error", reject);
    batch.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`git cat-file --batch ended with ${code}`))));
    batch.stdin.end(`${shas.join("\n")}\n`);
  });
}

function plainGitEnv(): NodeJS.ProcessEnv {
  return { ...process.env, ...gitShellConfig(), GIT_TERMINAL_PROMPT: "0" };
}
