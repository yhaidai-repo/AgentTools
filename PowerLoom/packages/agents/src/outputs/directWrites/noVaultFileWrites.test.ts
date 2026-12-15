import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { RUNTIME_FOLDERS, sourceFiles, withoutComments } from "./scanDirectWrites";

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../../../../../..");

// A vault's files change through PowerLoom's note endpoints only (single write API, stage 3: POST /api/vaults/{vault}/notes/write,
// trash, delete-draft). So no runtime file may import node's fs and write, move or remove files unless it is listed here with what
// it writes instead: a vault is not told apart from other folders by the code, so every fs writer is named, and a new one must be
// looked at. An entry ending in `/` covers the folder. The list can only shrink: an entry nothing matches any more fails.
const FS_WRITERS: Record<string, string> = {
  "AgentConfig/": "the agent config's own JSON file store (stage 4 moves the config)",
  "AgentUsage/": "telemetry: the usage log's own JSONL file store",
  "AgentRuntime/": "repo checkouts and worktrees, the CLI and runner homes, skill folders, shell scratch: no vault",
  "PowerLoom/apps/agent-runner/src/": "the runner's own homes (GSD and Codex extensions, sandbox worktree prep, maintenance lock): no vault",
  "PowerLoom/apps/browser/src/": "the browser service's own case and recording folders: no vault",
  "PowerLoom/packages/actions/src/loader/BuildCache.ts": "the action build cache: no vault",
  "PowerLoom/packages/actions/src/loader/testing/vaultFixture.ts": "the loader tests' temp vault folders: not a user's vault",
  "PowerLoom/packages/actions/src/loader/writeWorkspace.ts": "an action's temp build copy: no vault",
  "PowerLoom/packages/actions/src/testing/actionFixture.ts": "the action tests' temp script files: no vault",
  "PowerLoom/packages/actions/src/withScriptFolder.ts": "an action call's own empty temp folder (its cwd), removed after: no vault",
  "PowerLoom/packages/agents/scripts/writeToolCatalog.ts": "build script that writes a generated source file",
  "PowerLoom/packages/agents/src/DocUsageLog.ts": "telemetry: the doc-usage log (.usage/usage.jsonl in a vault), accepted as direct in the plan",
  "PowerLoom/packages/agents/src/codex/": "the Codex home of a run (auth file): no vault",
  "PowerLoom/packages/agents/src/github/": "a GitHub workspace's repo checkout: no vault",
  "PowerLoom/packages/agents/src/pcCheckouts/pcCheckoutFixture.ts": "the PC checkout tests' temp git repos: no vault",
  "PowerLoom/packages/agents/src/review/": "review checkouts of a repo: no vault",
  "PowerLoom/packages/agents/src/reviewChecks/": "review check checkouts of a repo: no vault",
  "PowerLoom/packages/agents/src/sandbox/": "repo snapshots and run branches handed to the sandbox: no vault",
  "PowerLoom/packages/agents/src/userActions/testing/vaultsFolder.ts": "the user action tests' temp vaults root: not a user's vault",
  "PowerLoom/packages/sandbox/src/SandboxClient.ts": "a download from a sandbox into a runner file: no vault",
  "PowerLoom/packages/vault/src/lint/testVault.ts": "the linter tests' temp vaults: not a user's vault",
  "PowerLoom/scripts/bundleService.mjs": "build script that empties a service's dist/ folder before bundling: no vault",
  "PowerLoom/scripts/reserve-incomplete-usage.mts": "operator script run by hand against usage files, not the runner",
};

const FS_IMPORT = /from "(?:node:)?fs(?:\/promises)?"/;
const FS_WRITE = /\b(?:writeFile|appendFile|rename|rm|rmdir|unlink|copyFile|cp|truncate|createWriteStream|writeFileSync|appendFileSync|renameSync|rmSync|rmdirSync|unlinkSync|copyFileSync|cpSync|truncateSync)\s*\(/;

export function writesFiles(source: string): boolean {
  const code = withoutComments(source);

  return FS_IMPORT.test(code) && FS_WRITE.test(code);
}

function runtimeFiles(): string[] {
  return RUNTIME_FOLDERS
    .flatMap((folder) => (existsSync(join(REPOSITORY_ROOT, folder)) ? sourceFiles(join(REPOSITORY_ROOT, folder)) : []))
    .map((file) => ({ file, name: relative(REPOSITORY_ROOT, file).replaceAll("\\", "/") }))
    .filter(({ file }) => /\bVaultWriter\b/.test(readFileSync(file, "utf8")) || writesFiles(readFileSync(file, "utf8")))
    .map(({ name }) => name);
}

const isListed = (file: string) => Object.keys(FS_WRITERS).some((entry) => (entry.endsWith("/") ? file.startsWith(entry) : file === entry));

describe("files written with node's fs", () => {
  it("are not a vault's: every runtime file that writes files is listed, so a new one is looked at", () => {
    const unlisted = runtimeFiles().filter((file) => !isListed(file));

    assert.deepEqual(unlisted, [], "write, trash or delete a vault note through PowerLoom's API (POST /api/vaults/{vault}/notes/...) instead, or list the file with what it writes");
  });

  it("are no longer written by a listed entry nothing matches: remove it", () => {
    const found = runtimeFiles();

    assert.deepEqual(Object.keys(FS_WRITERS).filter((entry) => !found.some((file) => (entry.endsWith("/") ? file.startsWith(entry) : file === entry))), []);
  });

  it("leave no VaultWriter in the runtime", () => {
    const users = runtimeFiles().filter((file) => /\bVaultWriter\b/.test(readFileSync(join(REPOSITORY_ROOT, file), "utf8")));

    assert.deepEqual(users, []);
  });
});

describe("the forms of a file write", () => {
  it("are found, whichever fs function writes", () => {
    assert.ok(writesFiles("import { writeFile } from \"node:fs/promises\";\nawait writeFile(join(deps.docsRoot, path), text);"));
    assert.ok(writesFiles("import { rm } from \"fs/promises\";\nawait rm(join(vaultsRoot, name), { recursive: true });"));
    assert.ok(writesFiles("import { renameSync } from \"node:fs\";\nrenameSync(a, b);"));
    assert.ok(writesFiles("import { appendFile } from \"node:fs/promises\";\nawait appendFile(`${vaultRoot}/log.md`, line);"));
  });

  it("leave reads, comments, and code that only calls the api", () => {
    assert.ok(!writesFiles("import { readFile } from \"node:fs/promises\";\nawait readFile(join(deps.docsRoot, path), \"utf8\");"));
    assert.ok(!writesFiles("import { readFile } from \"node:fs/promises\";\n// await writeFile(join(docsRoot, path), text);\nawait readFile(docsRoot);"));
    assert.ok(!writesFiles("await writeNoteVia(url, vault, path, text);\nconst docsRoot = root;"));
  });
});
