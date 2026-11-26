import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { git } from "./git";
import { createRepoTools } from "./repoTools";

let workspace: string;
let tools: Map<string, (input: Record<string, unknown>) => Promise<{ text: string }>>;

async function setUpRepo(): Promise<void> {
  workspace = await mkdtemp(join(tmpdir(), "repo-git-metadata-"));

  const repo = join(workspace, "POS");

  await git(["init", "-q", "-b", "main", repo]);
  await mkdir(join(repo, ".github"));
  await writeFile(join(repo, ".gitignore"), "bin/\n");
  await writeFile(join(repo, ".github", "build.yml"), "name: build\n");
  await symlink(join(repo, ".git"), join(repo, "metadata-alias"), process.platform === "win32" ? "junction" : "dir");

  tools = new Map(createRepoTools({ root: workspace, repos: ["POS"] }).map((tool) => [tool.name, tool.handler as never]));
}

function call(name: string, input: Record<string, unknown>) {
  return tools.get(name)!(input);
}

describe("repo tools and git metadata", () => {
  before(setUpRepo);
  after(() => rm(workspace, { recursive: true, force: true }));

  it("refuses every way into .git", async () => {
    const paths = ["POS/.git/config", "POS/.GIT/config", "POS/.github/../.git/config", "POS/metadata-alias/config"];
    const windowsSpellings = process.platform === "win32" ? ["POS/.git./config", "POS/.git /config", "POS/.git::$INDEX_ALLOCATION/config"] : [];

    for (const path of [...paths, ...windowsSpellings]) {
      await assert.rejects(call("read_file", { path, offset: 0 }), path);
    }

    await assert.rejects(call("list_files", { path: "POS/.git" }), /Git metadata/);
  });

  it("names the refusal", async () => {
    await assert.rejects(call("read_file", { path: "POS/.git/config", offset: 0 }), /Git metadata isn't readable/);
  });

  it("still reads and lists normal files, git's own dot files among them", async () => {
    const ignore = await call("read_file", { path: "POS/.gitignore", offset: 0 });
    const workflow = await call("read_file", { path: "POS/.github/build.yml", offset: 0 });
    const listed = await call("list_files", { path: "POS" });

    assert.match(ignore.text, /^1: bin\//);
    assert.match(workflow.text, /name: build/);
    assert.equal(listed.text, ".github/\n.gitignore");
  });
});
