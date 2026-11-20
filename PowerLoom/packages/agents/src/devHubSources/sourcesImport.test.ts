import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDeps } from "../models/AgentDeps";
import type { DevHubAccess } from "../models/DevHubAccess";
import type { UnpushedBranch } from "./models/UnpushedBranch";
import { importSources } from "./sourcesImport";

const SHA = "d".repeat(40);
const BASE = "e".repeat(40);

function branchOf(name: string): UnpushedBranch {
  return { repo: { name, catalogName: name.toUpperCase(), remoteUrl: `https://git/${name}`, defaultBranch: "main" }, branch: "feature/x", sha: SHA, base: "main" };
}

interface Harness {
  deps: AgentDeps;
  access: DevHubAccess;
  events: string[];
  files: string[];
  sent: { source: { repo: string }; bytes: number[] }[];
}

const accepted = () => ({ ok: true, value: { repo: "api", sha: SHA, path: "D:/s" } });

function harness(answer: (repo: string) => unknown = accepted, bundleFails = false): Harness {
  const events: string[] = [];
  const files: string[] = [];
  const sent: Harness["sent"] = [];
  const repoCache = {
    acquire: async (repos: { name: string }[]) => {
      events.push(`acquire ${repos[0].name}`);
    },
    release: (repos: { name: string }[]) => {
      events.push(`release ${repos[0].name}`);
    },
    bundleBranch: async (repo: { name: string }) => {
      if (bundleFails) {
        throw new Error("fatal: Refusing to create empty bundle.");
      }

      const file = join(mkdtempSync(join(tmpdir(), "bundle-test-")), "x.bundle");

      writeFileSync(file, Buffer.from([7, 8, 9]));
      files.push(file);

      return {
        file,
        base: BASE,
        sha: SHA,
        bytes: 3,
        dispose: async () => {
          events.push(`dispose ${repo.name}`);
          rmSync(file, { force: true });
        },
      };
    },
  };
  const client = {
    importSource: async (source: { repo: string }, bytes: Uint8Array) => {
      sent.push({ source, bytes: [...bytes] });
      events.push(`import ${source.repo}`);

      return answer(source.repo);
    },
  };

  return { deps: { repoCache } as unknown as AgentDeps, access: { client, url: "http://devhub", buildUnpushedBranches: true } as unknown as DevHubAccess, events, files, sent };
}

describe("importSources", () => {
  it("sends each branch's bundle under the catalogue's repo name, removes the file after the send and answers the sources", async () => {
    const run = harness();

    const answer = await importSources(run.deps, run.access, [branchOf("api")]);

    assert.deepEqual(answer, { ok: true, sources: [{ repo: "API", sha: SHA }] });
    assert.deepEqual(run.sent, [{ source: { repo: "API", base: BASE, sha: SHA }, bytes: [7, 8, 9] }]);
    assert.deepEqual(run.events, ["acquire api", "import API", "dispose api", "release api"]);
    assert.equal(existsSync(run.files[0]), false);
  });

  it("removes the bundle file and says what DevHub said when DevHub refuses it", async () => {
    const run = harness(() => ({ ok: false, message: "The bundle does not verify.", denied: false }));

    const answer = await importSources(run.deps, run.access, [branchOf("api")]);

    assert.equal(answer.ok, false);
    assert.match(answer.ok ? "" : answer.result.text, /DevHub did not take feature\/x of api: The bundle does not verify\. Nothing was started\./);
    assert.equal(existsSync(run.files[0]), false);
    assert.deepEqual(run.events.slice(-2), ["dispose api", "release api"]);
  });

  it("stops at the first refusal and leaves the later branches unsent", async () => {
    const run = harness((repo) => (repo === "API" ? { ok: false, message: "No.", denied: false } : accepted()));

    await importSources(run.deps, run.access, [branchOf("api"), branchOf("web")]);

    assert.deepEqual(run.sent.map((entry) => entry.source.repo), ["API"]);
  });

  it("answers a failed bundle as a result, releases the repo and sends nothing", async () => {
    const run = harness(undefined, true);

    const answer = await importSources(run.deps, run.access, [branchOf("api")]);

    assert.equal(answer.ok, false);
    assert.match(answer.ok ? "" : answer.result.text, /could not be bundled for DevHub: fatal: Refusing to create empty bundle\. Nothing was started\./);
    assert.deepEqual(run.sent, []);
    assert.deepEqual(run.events, ["acquire api", "release api"]);
  });
});
