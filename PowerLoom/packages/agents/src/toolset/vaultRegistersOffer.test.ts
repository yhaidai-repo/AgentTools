import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { runToolsetOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

const ISSUES = [
  "# Known issues",
  "## KI-001 Export drops the header",
  "> **Open** · Created 2026-10-01 · Updated 2026-10-01",
  "",
  "## [RESOLVED] KI-002 Login loops",
  "> **Fixed** · Created 2026-09-01 · Updated 2026-09-02",
  "",
].join("\n");

// A vaults root with the run's docs vault "work", holding the projects "shop" (two known issues) and "crm" (one).
async function vaults(test: TestContext): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "registers-run-"));
  const prior = process.env.VAULTS_DIR;

  for (const [project, text] of [["shop", ISSUES], ["crm", ISSUES.replaceAll("KI-0", "KI-9")]]) {
    await mkdir(join(root, "work", project), { recursive: true });
    await writeFile(join(root, "work", project, `${project}-known-issues.md`), text);
  }

  process.env.VAULTS_DIR = root;
  test.after(async () => {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;

    await rm(root, { recursive: true, force: true });
  });
}

async function toolsetOf(agentId: string) {
  return runToolsetOf(agentOf(agentId), agentId, {}, depsOf({ db: dbAnswering([{ name: "work", removedAt: null }]) }));
}

async function lister() {
  return (await toolsetOf("tech-writer")).tools("first message").find((tool) => tool.name === "vault_registers")!;
}

describe("vault_registers in a run's tools", () => {
  it("is given by the grants of the tech-writer's and the vault review's writer, and to no other run", async () => {
    const offered = async (agentId: string) => (await toolsetOf(agentId)).offered.filter((tool) => tool.name === "vault_registers").map((tool) => tool.source);
    const sourceOf = (agentId: string, key: string) => agentOf(agentId).integrationSpecs.find((spec) => spec.key === key)!.label;

    assert.deepEqual(await offered("tech-writer"), [sourceOf("tech-writer", "writeNotes")]);
    assert.deepEqual(await offered("vault-review"), [sourceOf("vault-review", "reviewVault")]);
    assert.deepEqual(await offered("planning"), []);
  });

  it("lists one project's register with the closed records, one line each", async (t) => {
    await vaults(t);
    const tool = await lister();

    const { text } = await tool.handler({ project: "shop", kind: "issues", openOnly: false });

    assert.deepEqual(Object.keys(tool.input), ["project", "kind", "openOnly", "awaitingReview", "offset", "limit"]);
    assert.match(text, /^- KI-001 \(Open\): Export drops the header · shop\/shop-known-issues\.md · 2026-10-01\n- KI-002 \(Fixed\): Login loops · shop\/shop-known-issues\.md · 2026-09-02\n\[turns: /);
  });

  it("says a register without records has none, and names the projects when the one asked for isn't one", async (t) => {
    await vaults(t);
    const tool = await lister();

    assert.match((await tool.handler({ project: "shop", kind: "facts", openOnly: false })).text, /^The register has no records\./);

    const unknown = await tool.handler({ project: "billing", kind: "issues", openOnly: false });

    assert.equal(unknown.isError, true);
    assert.match(unknown.text, /no project "billing". Projects: crm, shop\./);
  });
});
