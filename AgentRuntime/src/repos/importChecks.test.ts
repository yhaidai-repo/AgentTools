import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { requirePlainBundle } from "./bundleHeader";
import { requireWithinLimits } from "./importLimits";

const roots: string[] = [];

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "import-checks-"));

  roots.push(dir);

  return dir;
}

function bundleFile(header: string): string {
  const file = join(folder(), "run.bundle");

  writeFileSync(file, `${header}\nPACK-bytes`, "latin1");

  return file;
}

function plain(args: string[], cwd: string): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString().trim();
}

afterEach(() => {
  roots.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("requirePlainBundle", () => {
  it("accepts a v2 bundle and a v3 bundle with an object format, and refuses a filtered one, a file that is no bundle and an empty file", async () => {
    const ref = "0123456789abcdef0123456789abcdef01234567 refs/heads/x\n";

    await requirePlainBundle(bundleFile(`# v2 git bundle\n${ref}`));
    await requirePlainBundle(bundleFile(`# v3 git bundle\n@object-format=sha1\n${ref}`));
    await assert.rejects(requirePlainBundle(bundleFile(`# v3 git bundle\n@object-format=sha1\n@filter=blob:none\n${ref}`)), /filtered/);
    await assert.rejects(requirePlainBundle(bundleFile(`# v3 git bundle\n@filter=tree:0\n${ref}`)), /filtered/);
    await assert.rejects(requirePlainBundle(bundleFile("not a bundle")), /not a git bundle/);
    await assert.rejects(requirePlainBundle(bundleFile(`# v3 git bundle\n${"@object-format=sha1\n".repeat(70)}@filter=blob:none\n${ref}`)), /too many capability lines/);
    await assert.rejects(requirePlainBundle(bundleFile(`# v3 git bundle\n${"@object-format=sha1\n".repeat(5)}@filter=blob:none\n${ref}`)), /filtered/);
    await assert.rejects(requirePlainBundle(bundleFile(`# v3 git bundle\n${"@".repeat(70_000)}`)), /too many capability lines/);
    await assert.rejects(requirePlainBundle(bundleFile("")), /not a git bundle/);
  });
});

describe("requireWithinLimits", () => {
  // A repo with a base commit and a tip that adds three files of 1000 bytes each.
  function repoWithTip(): { gitDir: string; base: string; tip: string } {
    const dir = folder();

    plain(["init", "--quiet", "-b", "main"], dir);
    writeFileSync(join(dir, "a.txt"), "one\n");
    plain(["add", "."], dir);
    plain(["commit", "--quiet", "-m", "base"], dir);

    const base = plain(["rev-parse", "HEAD"], dir);

    for (const name of ["x", "y", "z"]) {
      writeFileSync(join(dir, `${name}.bin`), `${name}`.repeat(1000));
    }

    plain(["add", "."], dir);
    plain(["commit", "--quiet", "-m", "tip"], dir);

    return { gitDir: join(dir, ".git"), base, tip: plain(["rev-parse", "HEAD"], dir) };
  }

  it("accepts the objects of base..tip within the limits (a commit, a tree and three blobs)", async () => {
    const { gitDir, base, tip } = repoWithTip();

    await requireWithinLimits(gitDir, base, tip, { objects: 5, bytes: 3000 + 1000 });
  });

  it("refuses more objects than the limit allows", async () => {
    const { gitDir, base, tip } = repoWithTip();

    await assert.rejects(requireWithinLimits(gitDir, base, tip, { objects: 4, bytes: 1_000_000 }), /more than 4 new objects/);
  });

  it("refuses objects that add up to more than the limit once unpacked", async () => {
    const { gitDir, base, tip } = repoWithTip();

    await assert.rejects(requireWithinLimits(gitDir, base, tip, { objects: 100, bytes: 2500 }), /more than 2500 bytes/);
  });

  it("refuses a tip the clone does not have", async () => {
    const { gitDir, base } = repoWithTip();

    await assert.rejects(requireWithinLimits(gitDir, base, "0123456789abcdef0123456789abcdef01234567", { objects: 100, bytes: 1_000_000 }), /.+/);
  });
});
