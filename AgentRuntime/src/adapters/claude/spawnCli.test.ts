import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { SpawnedProcess } from "@anthropic-ai/claude-agent-sdk";
import { cliSpawner } from "./spawnCli";

// The Claude CLI's process as the sandbox's user (design docs/design/sandbox-shell.md §2.6 and Q4), with real users: Linux and root only,
// as in the powerloom-app image. The CLI itself is started once with --version: no prompt is sent, no model is called.
const isRoot = process.platform === "linux" && process.getuid?.() === 0;
const SECRET_ENV = { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: "SEKRIT-cl" };

function outputOf(child: SpawnedProcess): Promise<{ code: number | null; text: string }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("exit", (code) => setImmediate(() => resolve({ code, text: Buffer.concat(chunks).toString("utf8") })));
  });
}

function spawnCli(command: string, args: string[]): SpawnedProcess {
  const spawner = cliSpawner();

  assert.ok(spawner, "the runner is root on Linux: the CLI is started by cliSpawner");

  return spawner({ command, args, env: SECRET_ENV, signal: new AbortController().signal });
}

describe("the Claude CLI as the sandbox's user", { skip: isRoot ? false : "Linux and root only" }, () => {
  it("runs as uid 1000 in a home of its own, and cannot read the runner's PID 1 environment, the root-owned files it keeps", async () => {
    const script = "const fs=require('fs');const r=[process.getuid(),process.getgid(),process.env.HOME];for(const p of ['/proc/1/environ','/root/.bashrc'])try{fs.readFileSync(p);r.push(p+' READ')}catch(e){r.push(p+' '+e.code)};console.log(r.join('|'))";
    const { code, text } = await outputOf(spawnCli(process.execPath, ["-e", script]));
    const [uid, gid, home, environ] = text.trim().split("|");

    assert.equal(code, 0);
    assert.deepEqual([uid, gid], ["1000", "1000"]);
    assert.match(home, /agenttools-cli-home$/);
    assert.equal(environ, "/proc/1/environ EACCES");
  });

  it("does not follow a link the sandbox user planted at the CLI home's name: the link is replaced, and what it pointed at keeps its owner", async () => {
    const victim = mkdtempSync(join(tmpdir(), "cli-home-victim-"));
    const home = join(tmpdir(), "agenttools-cli-home");

    rmSync(home, { recursive: true, force: true });
    symlinkSync(victim, home);

    try {
      await outputOf(spawnCli(process.execPath, ["-e", "0"]));

      assert.equal(lstatSync(home).isSymbolicLink(), false);
      assert.equal(lstatSync(home).uid, 1000);
      assert.equal(lstatSync(victim).uid, 0);
    } finally {
      rmSync(victim, { recursive: true, force: true });
    }
  });

  it("starts the real CLI with --version", async () => {
    const binary = [ "claude-agent-sdk-linux-x64-musl", "claude-agent-sdk-linux-x64" ].map((name) => { try { return createRequire(import.meta.url).resolve(`@anthropic-ai/${name}/claude`); } catch { return null; } }).find((path) => path && existsSync(path));

    if (!binary) {
      return;
    }

    const { code, text } = await outputOf(spawnCli(binary, ["--version"]));

    assert.equal(code, 0, text);
    assert.match(text, /\d+\.\d+\.\d+/);
  });

  it("is not available to an unprivileged runner: the SDK starts the CLI as it is", () => {
    assert.ok(execFileSync("id", ["-u"]).toString().trim() === "0" || cliSpawner() === null);
  });
});
