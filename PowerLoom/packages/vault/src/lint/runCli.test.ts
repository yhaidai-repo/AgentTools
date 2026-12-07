import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { LintedFile } from "../models/LintedFile";
import { runCli } from "./runCli";
import { makeVault, note, writeFiles } from "./testVault";

async function cli(...args: string[]) {
  const output: string[] = [];
  const problems: string[] = [];
  const code = await runCli(args, (text) => output.push(text), (text) => problems.push(text));

  return { code, output, problems };
}

async function jsonRules(...args: string[]) {
  const { code, output } = await cli(...args, "--json");
  const { files } = JSON.parse(output[0]) as { files: LintedFile[] };

  return { code, files: files.map((file) => [file.path, file.issues.map((issue) => issue.rule)]) };
}

function git(root: string, ...args: string[]): void {
  execFileSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { stdio: "ignore" });
}

async function committedVault(files: Record<string, string>): Promise<string> {
  const root = await makeVault(files);

  git(root, "init");
  git(root, "add", "-A");
  git(root, "commit", "-m", "first");

  return root;
}

describe("vault-lint check", () => {
  it("reports only what the file added since HEAD, and exits 1 on a new error", async () => {
    const root = await committedVault({ "shop/a.md": note("[[old-gap]]") });
    const file = join(root, "shop/a.md");

    assert.deepEqual(await jsonRules("check", file), { code: 0, files: [[file, []]] });

    await writeFile(file, note("[[old-gap]] [[new-gap]]"));

    assert.deepEqual(await jsonRules("check", file), { code: 1, files: [[file, ["link-broken"]]] });
  });

  it("reports everything of a file without a committed version; warnings alone exit 0", async () => {
    const root = await makeVault({ "shop/a.md": note("10.1.2.3") });
    const { code, output } = await cli("check", join(root, "shop/a.md"));

    assert.equal(code, 0);
    assert.match(output[0], /a\.md: warning \[sensitive\] line 7: contains an IPv4 address/);
  });

  it("exits 2 on a usage problem", async () => {
    const outside = await mkdtemp(join(tmpdir(), "no-vault-"));
    const root = await makeVault();

    await writeFiles(outside, { "a.md": "text" });

    for (const args of [[], ["check"], ["staged"], ["other", "x"], ["check", join(outside, "a.md")], ["check", join(root, "gone.md")], ["staged", outside], ["check", "--nope"]]) {
      assert.equal((await cli(...args)).code, 2, args.join(" "));
    }
  });

  it("runs under tsx", async () => {
    const root = await makeVault({ "shop/a.md": "no frontmatter" });
    const script = fileURLToPath(new URL("./cli.ts", import.meta.url));
    const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), script, "check", join(root, "shop/a.md")], { encoding: "utf8" });

    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /frontmatter-missing/);
  });
});

describe("vault-lint staged", () => {
  it("checks the staged blob, not the working copy", async () => {
    const root = await committedVault({ "shop/a.md": note() });

    await writeFile(join(root, "shop/a.md"), note("[[staged-gap]]"));
    git(root, "add", "-A");
    await writeFile(join(root, "shop/a.md"), note("[[unstaged-gap]]"));

    const { code, output } = await cli("staged", root);

    assert.equal(code, 1);
    assert.match(output.join("\n"), /staged-gap/);
    assert.doesNotMatch(output.join("\n"), /unstaged-gap/);
  });

  it("compares a renamed note with its old path, and handles non-ASCII names", async () => {
    const root = await committedVault({ "shop/a.md": note("[[old-gap]]\n\nEnough text for git to see a rename.") });

    git(root, "mv", "shop/a.md", "shop/überblick.md");

    assert.deepEqual(await jsonRules("staged", root), { code: 0, files: [["shop/überblick.md", []]] });
  });

  it("works for a vault that is a folder of a larger repo", async () => {
    const repo = await mkdtemp(join(tmpdir(), "vault-repo-"));

    await writeFiles(repo, { "vault/AGENTS.md": "# no schema", "vault/shop/a.md": "[[old-gap]]" });
    git(repo, "init");
    git(repo, "add", "-A");
    git(repo, "commit", "-m", "first");
    await writeFiles(repo, { "vault/shop/a.md": "[[old-gap]] [[new-gap]]" });
    git(repo, "add", "-A");

    const { code, files } = await jsonRules("staged", join(repo, "vault"));

    assert.equal(code, 1);
    assert.deepEqual(files, [["AGENTS.md", ["rules"]], ["POWERLOOM.md", ["rules"]], ["shop/a.md", ["link-broken"]]]);
  });

  it("has nothing to say when no note is staged", async () => {
    const root = await committedVault({});

    assert.deepEqual(await jsonRules("staged", root), { code: 0, files: [] });
  });
});
