import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import type { z } from "zod";
import { DEFAULT_RECHECK_DAYS, MAX_RECHECK_DAYS } from "../factPeriod";
import { readFactSettings } from "../factSettings";
import type { CommandContext } from "../models/CommandContext";
import type { FactProposalInput } from "../models/FactProposalInput";
import type { Outcome } from "../models/Outcome";
import type { ProposedFact } from "../models/ProposedFact";
import type { RecordClosingInput } from "../models/RecordClosingInput";
import type { RegisterRecordInput } from "../models/RegisterRecordInput";
import { addRegisterRecordCommand } from "./addRegisterRecordCommand";
import { closeRegisterRecordCommand } from "./closeRegisterRecordCommand";
import { COMMANDS } from "./commandRegistry";
import { proposeFactCommand } from "./proposeFactCommand";
import { runCommand } from "./runCommand";
import { saveFactSettingsCommand } from "./saveFactSettingsCommand";

type Calls = { added: RegisterRecordInput[]; closed: RecordClosingInput[]; proposed: FactProposalInput[] };

function contextWith(calls: Calls, answer: Outcome<ProposedFact> = { ok: true, value: { itemId: "Q-001", existing: false } }): CommandContext {
  return {
    recordContext: { sessionId: "mcp-1" },
    powerloom: {
      addRegisterRecord: async (_vault: string, record: RegisterRecordInput) => (calls.added.push(record), { ok: true, value: "FACT-007" }),
      closeRegisterRecord: async (_vault: string, closing: RecordClosingInput) => (calls.closed.push(closing), { ok: true, value: { path: closing.path, id: closing.id, status: closing.status } }),
      proposeFact: async (_vault: string, proposal: FactProposalInput) => (calls.proposed.push(proposal), answer),
    },
  } as unknown as CommandContext;
}

const calls = (): Calls => ({ added: [], closed: [], proposed: [] });

describe("fact_propose", () => {
  it("is a command, so a chat gets the tool", () => {
    assert.ok(COMMANDS.some((command) => command.name === "fact.propose"));
  });

  it("asks the user through PowerLoom with the claim, the place, the period and the session's context, and writes nothing", async () => {
    const seen = calls();
    const input = proposeFactCommand.input.parse({ vault: "work", project: "shop", claim: "Orders are archived after 30 days", checkedIn: "OrderArchiver.Run", recheckDays: 30, context: { pbiId: 7, chatId: "codex-1" } });

    const outcome = await proposeFactCommand.run(contextWith(seen), input);

    assert.deepEqual(outcome, { ok: true, value: { itemId: "Q-001", existing: false } });
    assert.deepEqual(seen.proposed, [{ project: "shop", claim: "Orders are archived after 30 days", checkedIn: "OrderArchiver.Run", recheckDays: 30, context: { pbiId: 7, chatId: "codex-1", sessionId: "mcp-1" } }]);
    assert.deepEqual([seen.added, seen.closed], [[], []]);
  });

  it("passes the recommended kind on, takes only the three registers and names the buttons the user gets", async () => {
    const seen = calls();
    const input = proposeFactCommand.input.parse({ vault: "work", project: "shop", claim: "Orders are lost on retry", kind: "known-issue" });

    await proposeFactCommand.run(contextWith(seen), input);

    assert.equal(seen.proposed[0].kind, "known-issue");
    assert.equal(proposeFactCommand.input.safeParse({ vault: "work", project: "shop", claim: "x", kind: "bug" }).success, false);
    assert.equal(proposeFactCommand.input.safeParse({ vault: "work", project: "shop", claim: "x" }).success, true);
    assert.match(proposeFactCommand.description, /Add as known issue/);
    assert.match(proposeFactCommand.description, /Add as open question/);
  });

  it("passes a refusal on, and refuses a claim over several lines or a period out of range before calling", async () => {
    const seen = calls();
    const refused = await proposeFactCommand.run(contextWith(seen, { ok: false, error: "claim is one short line." }), proposeFactCommand.input.parse({ vault: "work", project: "shop", claim: "x" }));

    assert.deepEqual(refused, { ok: false, error: "claim is one short line." });
    assert.equal(proposeFactCommand.input.safeParse({ vault: "work", project: "shop", claim: "two\nlines" }).success, false);
    assert.equal(proposeFactCommand.input.safeParse({ vault: "work", project: "shop", claim: "x", recheckDays: 0 }).success, false);
    assert.equal(proposeFactCommand.input.safeParse({ vault: "work", project: "shop", claim: "x", recheckDays: 4000 }).success, false);
  });

  it("says that the user decides and what to check first", () => {
    assert.match(proposeFactCommand.description, /user confirms it/);
    assert.match(proposeFactCommand.description, /Add as fact/);
    assert.match(proposeFactCommand.description, /vault_registers/);
  });
});

describe("register_add and register_close for facts", () => {
  it("adds a fact with the claim as the title, no text and the place and period; a question still needs its text from the writer", async () => {
    const seen = calls();
    const input = addRegisterRecordCommand.input.parse({ vault: "work", project: "shop", kind: "facts", title: "Orders are archived after 30 days", checkedIn: "OrderArchiver.Run", recheckDays: 20 });

    const outcome = await addRegisterRecordCommand.run(contextWith(seen), input);

    assert.deepEqual(outcome, { ok: true, value: { id: "FACT-007" } });
    assert.deepEqual(seen.added, [{ project: "shop", kind: "facts", title: "Orders are archived after 30 days", default: [], options: [], checkedIn: "OrderArchiver.Run", recheckDays: 20, text: "", context: { sessionId: "mcp-1" } }]);
  });

  it("closes a fact with status retired and refuses a status it doesn't know", async () => {
    const seen = calls();
    const input = closeRegisterRecordCommand.input.parse({ vault: "work", path: "shop/shop-facts.md", id: "FACT-007", status: "retired", decision: "The archiver was removed." });

    const outcome = await closeRegisterRecordCommand.run(contextWith(seen), input);

    assert.deepEqual(outcome, { ok: true, value: { path: "shop/shop-facts.md", id: "FACT-007", status: "retired" } });
    assert.equal(seen.closed[0].status, "retired");
    assert.equal(closeRegisterRecordCommand.input.safeParse({ vault: "work", path: "p", id: "FACT-1", status: "stale", decision: "x" }).success, false);
  });
});

// The config table as one key → value map.
function settingsContextOf(store: Map<string, unknown>): CommandContext {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return { db } as unknown as CommandContext;
}

describe("the facts setting of a vault", () => {
  it("is read as saved, and null while the vault saved none: PowerLoom's own default applies", async () => {
    const store = new Map<string, unknown>();
    const context = settingsContextOf(store);

    const before = await readFactSettings(context.db, "work");

    store.set("vault:work:facts", { recheckDays: 45 });

    assert.deepEqual([before, await readFactSettings(context.db, "work")], [{ recheckDays: null }, { recheckDays: 45 }]);
  });

  it("is saved by PowerLoom for the vault asked, never written to the database here", async () => {
    const store = new Map<string, unknown>();
    const saved: { vault: string; days: number }[] = [];
    const context = { ...settingsContextOf(store), powerloom: { saveFactSettings: async (vault: string, settings: { recheckDays: number }) => (saved.push({ vault, days: settings.recheckDays }), { ok: true, value: settings }) } } as unknown as CommandContext;

    const result = await runCommand(saveFactSettingsCommand, context, { vault: "work", recheckDays: 45 });

    assert.deepEqual(result, { ok: true, value: { recheckDays: 45 } });
    assert.deepEqual(saved, [{ vault: "work", days: 45 }]);
    assert.equal(store.size, 0);
  });

  it("passes PowerLoom's refusal on, as for a vault it doesn't know", async () => {
    const context = { powerloom: { saveFactSettings: async () => ({ ok: false, error: "no-such isn't a vault." }) } } as unknown as CommandContext;

    assert.deepEqual(await runCommand(saveFactSettingsCommand, context, { vault: "no-such", recheckDays: 45 }), { ok: false, error: "no-such isn't a vault." });
  });

  it("refuses a period under a day, over ten years or fractional before calling PowerLoom", async () => {
    const context = { powerloom: { saveFactSettings: async () => { throw new Error("must not be called"); } } } as unknown as CommandContext;

    for (const recheckDays of [0, 3651, 1.5]) {
      assert.equal((await runCommand(saveFactSettingsCommand, context, { vault: "work", recheckDays })).ok, false, String(recheckDays));
    }
  });

  it("asks the user first, like every command that changes a setting", () => {
    assert.match(saveFactSettingsCommand.description, /ask the user/);
    assert.match(saveFactSettingsCommand.description, /after their yes/);
  });
});

describe("the re-check period's numbers", () => {
  const TEMPLATE = new URL("../../../../templates/vault/POWERLOOM.md", import.meta.url);

  it("are bounded by the one maximum in every command that takes a period, and described with the one default", () => {
    const withDays = (kind: string, recheckDays: number) => ({ vault: "work", project: "shop", kind, title: "A claim", claim: "A claim", recheckDays });

    for (const command of [addRegisterRecordCommand, proposeFactCommand, saveFactSettingsCommand]) {
      const kind = command === proposeFactCommand ? "fact" : "facts";

      assert.equal((command.input as unknown as z.ZodType).safeParse(withDays(kind, MAX_RECHECK_DAYS)).success, true, command.name);
      assert.equal((command.input as unknown as z.ZodType).safeParse(withDays(kind, MAX_RECHECK_DAYS + 1)).success, false, command.name);
    }

    for (const command of [addRegisterRecordCommand, proposeFactCommand]) {
      const field = (command.input as unknown as { shape: Record<string, { description?: string }> }).shape.recheckDays;

      assert.match(field.description ?? "", new RegExp(`${DEFAULT_RECHECK_DAYS} days unless set`), command.name);
    }

    assert.match(saveFactSettingsCommand.description, new RegExp(`${DEFAULT_RECHECK_DAYS} unless set`));
  });

  it("are the numbers the vault's POWERLOOM.md states", async () => {
    assert.ok((await readFile(TEMPLATE, "utf8")).includes(`(${DEFAULT_RECHECK_DAYS} unless set)`));
  });
});
