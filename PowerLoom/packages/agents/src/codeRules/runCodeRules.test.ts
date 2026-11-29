import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { DocsVault } from "../models/DocsVault";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { CODE_RULES_CONTRACT, codeRulesFiles } from "./codeRulesSkill";
import { READ_CODE_RULES_INTEGRATION } from "./readCodeRulesIntegration";
import { NO_CODE_RULES, loadRunCodeRules, plannedFilesOf } from "./runCodeRules";

const GLOBAL_NOTE = [
  "# Code rules", "", "## Layout", "",
  "### GR-003 Blank lines separate a method's steps", "> **Active** · lesson", "- Applies to: C# added by a change", "",
  "### GR-012 Ask the database for exactly what you need", "> **Active** · lesson", "- Applies to: queries added by a change", "",
  "### [RESOLVED] GR-004 A retired global rule", "> **Retired**", "",
].join("\n");
const REPO_NOTE = "# Code rules\n\n## Views\n\n### RV-001 No script in a view\n> **Active** · lesson\n- Applies to: PowerShell\n";
const OTHER_NOTE = "# Code rules\n\n## General\n\n### RV-002 Another repo's rule\n> **Active** · lesson\n";
const REPO = { name: "Shop-API", catalogName: "Shop API" };

async function withDocs(test: (deps: { docsRoot: string; docsVault: null }) => Promise<void>): Promise<void> {
  const docsRoot = await mkdtemp(join(tmpdir(), "code-rules-"));

  try {
    await mkdir(join(docsRoot, "code-rules"));
    await writeFile(join(docsRoot, "code-rules", "global.md"), GLOBAL_NOTE);
    await writeFile(join(docsRoot, "code-rules", "Shop-API.md"), REPO_NOTE);
    await writeFile(join(docsRoot, "code-rules", "Other.md"), OTHER_NOTE);
    await test({ docsRoot, docsVault: null });
  } finally {
    await rm(docsRoot, { recursive: true, force: true });
  }
}

describe("loadRunCodeRules", () => {
  it("gives every active rule of the repo and the global ones in full when the plan names no file", async () => {
    await withDocs(async (deps) => {
      const rules = await loadRunCodeRules(deps, agentOf("implementation"), REPO, []);

      assert.match(rules.matched, /### RV-001 No script in a view/);
      assert.match(rules.matched, /### GR-012 Ask the database/);
      assert.doesNotMatch(rules.matched, /GR-004|RV-002/);
      assert.deepEqual([rules.unmatched, rules.all], [[], ""]);
    });
  });

  it("gives in full the rules that apply to the plan's files, a line for each other one and all of them to look up", async () => {
    await withDocs(async (deps) => {
      const rules = await loadRunCodeRules(deps, agentOf("implementation"), REPO, ["src/Orders/OrderArchiver.cs"]);

      assert.match(rules.matched, /### GR-003 Blank lines/);
      assert.doesNotMatch(rules.matched, /GR-012|RV-001/);
      assert.deepEqual(rules.unmatched, ["- RV-001 No script in a view (applies to: PowerShell)", "- GR-012 Ask the database for exactly what you need (applies to: queries added by a change)"]);
      assert.match(rules.all, /### GR-012 Ask the database/);
    });
  });

  it("gives none to an agent whose Config doesn't grant the rules, or in a vault without rules notes", async () => {
    await withDocs(async (deps) => {
      const shipped = agentOf("implementation");
      const integrations = { ...shipped.capabilities.integrations, [READ_CODE_RULES_INTEGRATION]: false };
      const agent = { ...shipped, capabilities: { ...shipped.capabilities, integrations } };

      assert.deepEqual(await loadRunCodeRules(deps, agent, REPO, []), NO_CODE_RULES);
    });

    const missing = { docsRoot: join(tmpdir(), "no-such-vault"), docsVault: null };

    assert.deepEqual(await loadRunCodeRules(missing, agentOf("implementation"), REPO, []), NO_CODE_RULES);
  });

  it("goes on without rules, saying why, when a note can't be read", async () => {
    const docsVault = { readNote: async () => { throw new Error("the vault is not reachable"); } } as unknown as DocsVault;
    const rules = await loadRunCodeRules({ docsRoot: "unused", docsVault }, agentOf("implementation"), REPO, []);

    assert.equal(rules.matched, "");
    assert.match(rules.problem!, /code rules of Shop API could not be read.*the vault is not reachable/);
  });
});

describe("plannedFilesOf", () => {
  it("names each file of the plan's tasks once", () => {
    const plan = { plans: [{ tasks: [{ files: ["a.cs", "b.cs"] }] }, { tasks: [{ files: ["a.cs"] }] }] } as never;

    assert.deepEqual(plannedFilesOf({ plan }), ["a.cs", "b.cs"]);
    assert.deepEqual(plannedFilesOf(null), []);
  });
});

describe("codeRulesFiles", () => {
  it("writes the matched rules and the index under the order to fix every break, with all rules beside them", () => {
    const [skill, all] = codeRulesFiles({ matched: "### GR-003 Blank lines", unmatched: ["- GR-012 Ask the database"], all: "every rule", problem: null });

    assert.equal(skill.path, "powerloom-skills/powerloom-code-rules/SKILL.md");
    assert.ok(skill.content.includes(CODE_RULES_CONTRACT));
    assert.match(skill.content, /Never defer, skip or accept a rule break/);
    assert.match(skill.content, /### GR-003 Blank lines[\s\S]*## Other rules[\s\S]*ALL-RULES\.md[\s\S]*- GR-012/);
    assert.deepEqual(all, { path: "powerloom-skills/powerloom-code-rules/ALL-RULES.md", content: "every rule\n" });
    assert.deepEqual(codeRulesFiles(NO_CODE_RULES), []);
  });
});
