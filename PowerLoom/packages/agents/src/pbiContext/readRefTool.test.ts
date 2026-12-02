import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { ownedTaskDb } from "../testing/ownedTaskDb";
import { createReadPbiTool, createReadRefTool } from "./readRefTool";

const FACT = "# Facts\n\n## FACT-077 Leads close in 30 days\n> **Current** · Created 2026-10-01 · Updated 2026-10-01 · Re-check after 2027-01-01\n";

// Two vaults under one vaults root, each with a project holding FACT-077; the db knows both as active vaults.
async function withVaults(test: (backlogRootOf: (vault: string) => string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "read-ref-tool-"));
  const prior = process.env.VAULTS_DIR;

  for (const [vault, project] of [["work", "crm"], ["other", "hr"]]) {
    await mkdir(join(root, vault, project), { recursive: true });
    await writeFile(join(root, vault, project, `${project}-facts.md`), FACT.replace("Leads", project === "crm" ? "Leads" : "Hires"));
  }

  process.env.VAULTS_DIR = root;

  try {
    await test((vault) => join(root, "backlog", vault));
  } finally {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;
  }
}

function vaultsDb(): PowerLoomDb {
  const names = [{ name: "other", removedAt: null }, { name: "work", removedAt: null }];

  return { select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve([names[1]]), { orderBy: async () => names }) }) }) } as unknown as PowerLoomDb;
}

describe("a run's ref_read and its alias pbi_read", () => {
  it("read the facts of the run's vault only, the alias as the tool does", async () => {
    await withVaults(async (backlogRootOf) => {
      for (const create of [createReadRefTool, createReadPbiTool]) {
        const tool = create(vaultsDb(), backlogRootOf("work"));
        const inVault = await tool.handler({ ref: "crm/FACT-77" });
        const otherVault = await tool.handler({ ref: "hr/FACT-77" });

        assert.match(inVault.text, /^# FACT-077 \(crm\): Leads close in 30 days/, tool.name);
        assert.deepEqual([otherVault.isError, otherVault.text.startsWith("Nothing found for hr/FACT-77")], [true, true], tool.name);
      }
    });
  });

  it("read a task only when the run's vault owns it, the alias as the tool does", async () => {
    for (const create of [createReadRefTool, createReadPbiTool]) {
      const own = await create(ownedTaskDb(true), "/backlog/work").handler({ ref: "TASK-RT-1-001" });
      const foreign = await create(ownedTaskDb(false), "/backlog/work").handler({ ref: "TASK-RT-1-001" });

      assert.match(own.text, /"body": "canary"/, tool(create));
      assert.deepEqual([foreign.isError, foreign.text], [true, "Nothing found for TASK-RT-1-001. Use a reference exactly as a PBI context lists it."], tool(create));
    }
  });
});

function tool(create: typeof createReadRefTool): string {
  return create === createReadRefTool ? "ref_read" : "pbi_read";
}
