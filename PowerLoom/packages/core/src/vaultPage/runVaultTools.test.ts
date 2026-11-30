import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { vaultReviewDecision, type PowerLoomDb } from "@powerloom/db";
import { getVaultRegistersAction } from "../actions/getVaultRegistersAction";
import { listVaultNotesAction } from "../actions/listVaultNotesAction";
import type { ActionAgentRun } from "../models/ActionAgentRun";
import type { ActionContext } from "../models/ActionContext";

const SHOP_ISSUES = [
  "# Known issues",
  "## KI-001 Export drops the header",
  "> **Open** · Created 2026-10-01 · Updated 2026-10-01",
  "",
  "## KI-002 Login loops",
  "> **Open** · Created 2026-10-02 · Updated 2026-10-02",
  "",
  "## [RESOLVED] KI-003 Old one",
  "> **Fixed** · Created 2026-09-01 · Updated 2026-09-02",
  "",
].join("\n");
const WWW_LOG = [
  "# What went wrong",
  "## WWW-001 Skipped the check",
  "- Created: 2026-10-05 · Updated: 2026-10-06",
  "- Kind: process",
  "- Project: shop",
  "- Fault: Agent",
  "- Status: open",
  "",
].join("\n");

// The vaults root with the vault "work": a www-log, shop's known issues and a few notes (one protected).
async function vaultsRoot(test: TestContext): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "run-vault-tools-"));
  const prior = process.env.VAULTS_DIR;

  await mkdir(join(root, "work", "shop", "orders"), { recursive: true });
  await writeFile(join(root, "work", "www-log.md"), WWW_LOG);
  await writeFile(join(root, "work", "shop", "shop-known-issues.md"), SHOP_ISSUES);
  await writeFile(join(root, "work", "shop", "orders", "rule.md"), "---\ntitle: Order rule\n---\n# Order rule\n");
  await writeFile(join(root, "work", "index.md"), "# Index\n");
  process.env.VAULTS_DIR = root;
  test.after(() => {
    if (prior === undefined) delete process.env.VAULTS_DIR;
    else process.env.VAULTS_DIR = prior;
  });
}

// The vault is active; the review decided the given records (path and id) on the given day.
function dbWith(decisions: { path: string; recordId: string; decidedAt: Date }[]): PowerLoomDb {
  const from = (table: unknown) => ({ where: async () => (table === vaultReviewDecision ? decisions : [{ name: "work", removedAt: null }]) });

  return { select: () => ({ from }) } as unknown as PowerLoomDb;
}

function runContext(db: PowerLoomDb, options: Record<string, unknown> = {}): ActionContext {
  const callingRun = { agent: { options } } as unknown as ActionAgentRun;

  return { db, sessionVault: "work", run: callingRun, callingRun } as unknown as ActionContext;
}

async function runForm<T>(action: { inRun?: { input: { parse(input: unknown): unknown } } }, input: unknown): Promise<T> {
  return action.inRun!.input.parse(input) as T;
}

async function registerLines(context: ActionContext, input: Record<string, unknown>): Promise<string> {
  const parsed = await runForm<never>(getVaultRegistersAction, input);
  const outcome = await getVaultRegistersAction.run(context, parsed);

  assert.equal(outcome.ok, true);

  return outcome.ok ? outcome.value.text! : "";
}

describe("vault_registers in a run", () => {
  it("lists the whole vault when no project is named: the log and every project's register, with the register note and the date", async (t) => {
    await vaultsRoot(t);

    const text = await registerLines(runContext(dbWith([])), { openOnly: true });

    assert.match(text, /^- WWW-001 \(open\): Skipped the check · www-log\.md · 2026-10-05$/m);
    assert.match(text, /^- KI-001 \(Open\): Export drops the header · shop\/shop-known-issues\.md · 2026-10-01$/m);
    assert.doesNotMatch(text, /KI-003/);
  });

  it("with awaitingReview leaves out the records the review decided within its period, unless they changed since", async (t) => {
    await vaultsRoot(t);
    const decided = new Date();
    const keptKi001 = { path: "shop/shop-known-issues.md", recordId: "KI-001", decidedAt: decided };
    const keptWww = { path: "www-log.md", recordId: "WWW-001", decidedAt: new Date("2026-10-05T10:00:00Z") };

    const text = await registerLines(runContext(dbWith([keptKi001, keptWww])), { awaitingReview: true });

    assert.doesNotMatch(text, /KI-001/);
    assert.match(text, /KI-002/);
    assert.match(text, /WWW-001/, "the log record changed on 2026-10-06, after the decision of the 5th");
  });

  it("with awaitingReview lists no facts and no closed records", async (t) => {
    await vaultsRoot(t);

    const text = await registerLines(runContext(dbWith([])), { awaitingReview: true, kind: "all" });

    assert.doesNotMatch(text, /KI-003|FACT-/);
  });

  it("pages its lines and says where the next page starts", async (t) => {
    await vaultsRoot(t);

    const first = await registerLines(runContext(dbWith([])), { openOnly: true, limit: 1 });
    const next = await registerLines(runContext(dbWith([])), { openOnly: true, limit: 5, offset: 2 });

    assert.match(first, /\n… 2 more; call again with offset 1\.$/);
    assert.doesNotMatch(next, /more; call again/);
  });

  it("keeps the chat's input: no review or paging fields beyond awaitingReview", () => {
    assert.deepEqual(Object.keys((getVaultRegistersAction.input as unknown as { shape: object }).shape), ["vault", "kind", "openOnly", "awaitingReview"]);
  });
});

describe("vault_notes in a run", () => {
  async function noteLines(input: Record<string, unknown>): Promise<string> {
    const parsed = await runForm<never>(listVaultNotesAction, input);
    const outcome = await listVaultNotesAction.run(runContext(dbWith([])), parsed);

    assert.equal(outcome.ok, true);

    return outcome.ok ? (outcome.value as { text: string }).text : "";
  }

  it("lists the vault's notes, one line each, with the protected ones marked", async (t) => {
    await vaultsRoot(t);

    const text = await noteLines({});

    assert.match(text, /^shop\/orders\/rule\.md · "Order rule"$/m);
    assert.match(text, /^www-log\.md · "What went wrong" · protected$/m);
  });

  it("keeps the notes under a folder, and those a search matches", async (t) => {
    await vaultsRoot(t);

    assert.equal(await noteLines({ folder: "shop/orders/" }), "shop/orders/rule.md · \"Order rule\"");
    assert.match(await noteLines({ search: "known" }), /shop\/shop-known-issues\.md/);
    assert.equal(await noteLines({ folder: "nowhere/" }), "No notes there.");
  });
});
