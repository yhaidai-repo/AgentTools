import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { closeRegisterRecordAction, getVaultRegistersAction, listVaultNotesAction, type ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { actionOfTool, stagedActionToolOf } from "../actionTool";
import { createAgentDocTools } from "../stage";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { dbAnswering, depsOf } from "../toolset/catalog/standIns";
import { agentOf } from "../userActions/testing/grantedUserAction";
import type { ReviewLimits } from "./models/ReviewLimits";
import type { VaultReviewDraft } from "./models/VaultReviewDraft";
import { ReviewScope } from "./ReviewScope";
import { stagedRecordClosing } from "./stagedRecordClosing";

// One tool per job: the vault review closes, lists, reads, searches and lists notes with the tools chats have.

const REGISTER = "shop/shop-known-issues.md";
const ISSUES = [
  "# Known issues",
  "",
  "## KI-001 Export drops the header",
  "> **Open** · Created 2026-10-01 · Updated 2026-10-01",
  "",
  "## KI-002 Login loops",
  "> **Open** · Created 2026-10-02 · Updated 2026-10-02",
  "",
].join("\n");
const FEATURE = "# Export\n\nThe export header is written again since PBI 4711 (commit abc1234), so KI-001 is fixed.\n";
const FIX_QUOTE = "The export header is written again since PBI 4711";
const LIMITS: ReviewLimits = { maxNotesPerRun: 5, maxLinkFixesPerRun: 5, maxRecordsPerRun: 1, maxFactsPerRun: 5 };
const REMOVED_TOOLS = ["close_record", "list_notes", "list_open_records", "read_note", "search_vault"];
const KEPT_REVIEW_TOOLS = ["keep_record", "keep_note", "remove_note", "request_actualization", "fix_link", "fact_holds", "fact_stale", "fact_unchecked", "list_links", "list_backlinks", "list_invalid_links", "list_stale_notes", "list_unlinked_notes", "list_waiting_drafts", "list_due_facts", "write_review_summary"];
const SHARED_TOOLS = ["register_close", "vault_registers", "vault_notes", "read_doc", "search_docs", "list_docs"];
const CLOSE_KI_001 = { vault: "work", path: REGISTER, id: "KI-001", status: "fixed", decision: "Fixed in PBI 4711 (commit abc1234).", evidence: [{ path: "shop/export.md", quote: FIX_QUOTE }] };

// Every query of the review's "settled" lookups answers no rows.
function emptyDb(): PowerLoomDb {
  const chain: Record<string, unknown> = { then: (resolve: (rows: unknown[]) => void) => resolve([]) };

  for (const method of ["select", "from", "leftJoin", "where", "orderBy", "limit"]) {
    chain[method] = () => chain;
  }

  return chain as unknown as PowerLoomDb;
}

async function vaultsRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "review-shared-tools-"));

  await mkdir(join(root, "work", "shop"), { recursive: true });
  await writeFile(join(root, "work", REGISTER), ISSUES);
  await writeFile(join(root, "work", "shop", "export.md"), FEATURE);

  return root;
}

async function closing(): Promise<{ tool: ToolDefinition<any>; draft: VaultReviewDraft; root: string }> {
  const root = await vaultsRoot();
  const draft: VaultReviewDraft = { decisions: [], linkFixes: [], records: [], facts: [], findings: [], summary: null };
  const scope = new ReviewScope(emptyDb(), root, ["work"], { staleDays: 15, now: new Date("2026-11-30") }, 5);
  const tool = stagedActionToolOf(closeRegisterRecordAction, {} as ActionContext, stagedRecordClosing(scope, draft, LIMITS));

  return { tool, draft, root };
}

describe("register_close in the vault review's run", () => {
  it("is the chat's tool: the same action, under its name, with the evidence the review needs", async () => {
    const { tool } = await closing();

    assert.equal(tool.name, "register_close");
    assert.equal(actionOfTool(tool), closeRegisterRecordAction);
    assert.deepEqual(Object.keys(tool.input), ["vault", "path", "id", "status", "duplicateOf", "decision", "evidence"]);
  });

  it("notes a close the vault's own words settle, and writes nothing before the run succeeds", async () => {
    const { tool, draft, root } = await closing();

    const answer = await tool.handler(CLOSE_KI_001 as never);

    assert.equal(answer.isError, undefined);
    assert.match(answer.text, /^close shop\/shop-known-issues\.md KI-001 noted \(1 of 1 records\)\./);
    assert.deepEqual(draft.records.map((record) => [record.recordId, record.action, record.closing?.status]), [["KI-001", "close", "fixed"]]);
    assert.equal(await readFile(join(root, "work", REGISTER), "utf8"), ISSUES);
  });

  it("refuses a close whose quote isn't in the note, whatever the reason, and notes nothing", async () => {
    const { tool, draft } = await closing();

    const answer = await tool.handler({ ...CLOSE_KI_001, evidence: [{ path: "shop/export.md", quote: "the code now writes the header again" }] } as never);

    assert.equal(answer.isError, true);
    assert.match(answer.text, /^Not noted: evidence not found; quote a note of this vault word for word/);
    assert.deepEqual(draft.records, []);
  });

  it("refuses a record the run doesn't check, a duplicate without the record it repeats and a cap that is reached", async () => {
    const { tool, draft } = await closing();

    const unknown = await tool.handler({ ...CLOSE_KI_001, id: "KI-099" } as never);
    const noDuplicate = await tool.handler({ ...CLOSE_KI_001, status: "duplicate" } as never);

    await tool.handler(CLOSE_KI_001 as never);

    const capped = await tool.handler({ ...CLOSE_KI_001, id: "KI-002" } as never);

    assert.match(unknown.text, /has no open record KI-099; vault_registers \(awaitingReview\) lists/);
    assert.match(noDuplicate.text, /a duplicate needs duplicateOf/);
    assert.match(capped.text, /cap of 1 records is reached/);
    assert.deepEqual(draft.records.map((record) => record.recordId), ["KI-001"]);
  });

  it("takes no retired status: a fact is never retired by the review", async () => {
    const { tool } = await closing();

    const answer = await tool.handler({ ...CLOSE_KI_001, status: "retired" } as never);

    assert.equal(answer.isError, true);
  });
});

describe("register_close in a chat", () => {
  it("keeps the user's guard: it asks to be confirmed, names no evidence and still retires facts", () => {
    const retiring = { vault: "work", path: "shop/shop-facts.md", id: "FACT-001", status: "retired", decision: "No longer true." };

    assert.match(closeRegisterRecordAction.description, /Confirm with the user first/);
    assert.equal(closeRegisterRecordAction.effect, "destructive");
    assert.equal(closeRegisterRecordAction.inRun, undefined);
    assert.deepEqual(Object.keys((closeRegisterRecordAction.input as unknown as { shape: object }).shape), ["context", "vault", "path", "id", "status", "duplicateOf", "decision"]);
    assert.equal(closeRegisterRecordAction.input.safeParse(retiring).success, true);
  });
});

describe("the vault review's run", () => {
  async function toolsetOf(agentId: string, input: Parameters<typeof runToolsetOf>[2] = {}, overrides: Record<string, unknown> = {}) {
    return runToolsetOf(agentOf(agentId), agentId, input, depsOf({ db: dbAnswering([{ name: "work", removedAt: null }]), ...overrides }));
  }

  it("is given the tools the chats have for each job: register_close, vault_registers, vault_notes, read_doc and search_docs", async () => {
    const names = (await toolsetOf("vault-review")).offered.map((tool) => tool.name);

    assert.deepEqual(SHARED_TOOLS.filter((name) => !names.includes(name)), []);
  });

  it("is given none of the tools those replaced, and keeps the verdict and upkeep tools of its own", async () => {
    const names = (await toolsetOf("vault-review")).offered.map((tool) => tool.name);

    assert.deepEqual(names.filter((name) => REMOVED_TOOLS.includes(name)), []);
    assert.deepEqual(KEPT_REVIEW_TOOLS.filter((name) => !names.includes(name)), []);
  });

  it("lists, closes and lists notes with the actions the chats run", async () => {
    const tools = (await toolsetOf("vault-review")).tools("first message");
    const actionOf = (name: string) => actionOfTool(tools.find((tool) => tool.name === name)!);

    assert.equal(actionOf("vault_registers"), getVaultRegistersAction);
    assert.equal(actionOf("vault_notes"), listVaultNotesAction);
    assert.equal(actionOf("register_close"), closeRegisterRecordAction);
  });

  it("reads and searches without logging use, as the review's own read tools did", async () => {
    const root = await vaultsRoot();
    const uses: string[] = [];
    const docUsageLog = { record: async (paths: string[], kind: string) => { uses.push(`${kind} ${paths.join(",")}`); } };
    const deps = depsOf({ docsRoot: join(root, "work"), docUsageLog });
    const useDocs = async (logsUse: boolean) => {
      const tools = createAgentDocTools(deps, "vault-review", "RUN-1", join(root, "work"), logsUse);

      await tools.find((tool) => tool.name === "read_doc")!.handler({ path: "shop/export.md", offset: 0 } as never);
      await tools.find((tool) => tool.name === "search_docs")!.handler({ query: "header", dir: "" } as never);
    };

    await useDocs(false);
    assert.deepEqual(uses, []);

    await useDocs(true);
    assert.deepEqual(uses, ["read shop/export.md", "search shop/export.md,shop/shop-known-issues.md"]);
  });

  it("is the only run whose read_doc leaves the usage log alone: the tech-writer's reads count", async () => {
    const root = await vaultsRoot();
    const uses: string[] = [];
    const docUsageLog = { record: async (paths: string[]) => { uses.push(paths.join(",")); } };
    const readIn = async (agentId: string) => {
      const toolset = await toolsetOf(agentId, { docsRoot: join(root, "work") }, { docsRoot: join(root, "work"), docUsageLog });

      await toolset.tools("first message").find((tool) => tool.name === "read_doc")!.handler({ path: "shop/export.md", offset: 0 } as never);
    };

    await readIn("vault-review");
    assert.deepEqual(uses, []);

    await readIn("tech-writer");
    assert.deepEqual(uses, ["shop/export.md"]);
  });
});
