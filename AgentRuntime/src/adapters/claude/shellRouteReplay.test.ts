import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { replayFolder } from "./replayFolder";
import { replayCommand } from "./shellRouteReplay";

// The replay is a real command that a real shell runs, as the CLI's shell does (as the sandbox user where the runner is root).
function runReplay(command: string) {
  const dropRights = process.platform === "linux" && process.getuid?.() === 0;

  return spawnSync("bash", ["-c", command], { encoding: "utf8", ...(dropRights ? { uid: 1000, gid: 1000 } : {}) });
}

function isRoot(): boolean {
  return process.platform === "linux" && process.getuid?.() === 0;
}

describe("the replay of a host's result", () => {
  it("prints the output, ends with the exit code and the folder, and removes its file without an error", () => {
    const command = replayCommand("toolu_replay_1", { exitCode: 3, output: "from the sandbox\n", folder: process.cwd().replace(/\\/g, "/") });
    const file = /^cat -- '([^']+)'/.exec(command)?.[1] ?? "";

    assert.equal(existsSync(file), true);

    const ran = runReplay(command);

    assert.equal(ran.stdout, "from the sandbox\n");
    assert.equal(ran.stderr, "");
    assert.equal(ran.status, 3);
    assert.equal(existsSync(file), false);
  });

  it("keeps its files in a folder of the runner process that nobody else can read, and leaves nothing behind", { skip: process.platform === "win32" ? "file modes" : false }, () => {
    const command = replayCommand("toolu_replay_2", { exitCode: 0, output: "secret output" });
    const file = /^cat -- '([^']+)'/.exec(command)?.[1] ?? "";

    // Where the runner is root the folder is the runner's, sticky like /tmp (1733): the CLI's user can add and use its own file, not list the folder.
    assert.equal(statSync(replayFolder()).mode & 0o7777, isRoot() ? 0o1733 : 0o700);
    assert.equal(statSync(file).mode & 0o077, 0);

    runReplay(command);

    assert.deepEqual(readdirSync(replayFolder()).filter((name) => name.startsWith("toolu_replay_2")), []);
  });

  it("never writes through a link planted at the file's name: the link is removed and the file is a new one", { skip: process.platform === "win32" ? "links" : false }, () => {
    const outside = mkdtempSync(join(tmpdir(), "replay-victim-"));
    const victim = join(outside, "victim.txt");
    const plant = join(replayFolder(), "toolu_replay_3.txt");

    try {
      symlinkSync(victim, plant);

      const command = replayCommand("toolu_replay_3", { exitCode: 0, output: "replayed" });

      assert.equal(existsSync(victim), false);
      assert.equal(lstatSync(plant).isSymbolicLink(), false);
      assert.equal(readFileSync(plant, "utf8"), "replayed");
      runReplay(command);
    } finally {
      rmSync(outside, { recursive: true, force: true });
      rmSync(plant, { force: true });
    }
  });
});
