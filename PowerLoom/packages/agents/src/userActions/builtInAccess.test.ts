import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ACTIONS, effectNameOf, findAction, type ActionContext } from "@powerloom/core";
import { z } from "zod";
import { BUILT_IN_ACCESS } from "./builtInAccess";
import { invokeRefusal } from "./invokeLimits";
import { inputNames } from "./testing/inputNames";
import { REVIEWED_INPUTS } from "./testing/reviewedBuiltInInputs";

const PERSON = { actor: "chat:claude" } as ActionContext;

function refusalOf(name: string, input: unknown = {}): string {
  return invokeRefusal(findAction(name)!, PERSON, input) ?? "";
}

function shapeOf(name: string): string[] {
  return Object.keys((findAction(name)!.input as unknown as { shape: Record<string, unknown> }).shape);
}

function namesOf(kind: string): string[] {
  return Object.entries(BUILT_IN_ACCESS).filter(([, access]) => access.kind === kind).map(([name]) => name);
}

function allowedNames(): string[] {
  return [...namesOf("ownVault"), ...namesOf("sharedRead")];
}

// The names a script may set: every name of the input but the ones the entry keeps back, with what is nested in them.
function settableNames(name: string): string[] {
  const access = BUILT_IN_ACCESS[name]!;
  const keptBack = access.kind === "ownVault" ? (access.withoutInputs ?? []) : [];
  const isKeptBack = (path: string) => keptBack.some((input) => path === input || path === `${input}?` || path.startsWith(`${input}.`));

  return inputNames(findAction(name)!.input).filter((path) => !isKeptBack(path));
}

describe("the built-ins a user action may invoke", () => {
  it("lists every built-in, and only built-ins: a new one needs a decision here", () => {
    assert.deepEqual(Object.keys(BUILT_IN_ACCESS).sort(), ACTIONS.map((action) => action.name).sort());
  });

  it("pins to the vault only actions that take one, and keeps back only inputs they have", () => {
    for (const name of namesOf("ownVault")) {
      const access = BUILT_IN_ACCESS[name] as { withoutInputs?: string[] };

      assert.ok(shapeOf(name).includes("vault"), `${name} takes no vault`);
      assert.deepEqual((access.withoutInputs ?? []).filter((input) => !shapeOf(name).includes(input)), [], name);
    }
  });

  it("treats only reads without a vault input as shared reads", () => {
    for (const name of namesOf("sharedRead")) {
      assert.deepEqual([findAction(name)!.effect, shapeOf(name).includes("vault")], ["read", false], name);
    }
  });

  it("leaves a script only reviewed inputs: a new or renamed one, nested too, needs a decision", () => {
    assert.deepEqual(Object.keys(REVIEWED_INPUTS).sort(), allowedNames().sort());

    for (const name of allowedNames()) {
      assert.deepEqual(settableNames(name), REVIEWED_INPUTS[name], name);
    }
  });

  it("writes only these: any other write a script may call needs a decision", () => {
    const writes = allowedNames().filter((name) => effectNameOf(findAction(name)!) !== "read");

    assert.deepEqual(writes.sort(), ["fact.propose", "failure.report", "pbi.create", "register.add", "register.close", "vault.trashDelete", "vault.trashRestore", "www.create"]);
  });

  it("refuses what changes settings or security controls, starts unwatched work, or clears the vault", () => {
    const controls = ["browser.saveSettings", "sandbox.saveSettings", "sandbox.savePackageFeed", "sandbox.removePackageFeed", "sensitive.saveSettings", "fact.saveSettings", "workHours.saveSettings", "repo.enable", "repo.addLocal", "repo.remove", "repo.saveCommands", "review.addLocal"];
    const work = ["task.create", "schedule.save", "flow.save", "pbi.sync", "pbi.importNow", "pullRequests.sync", "vault.capture", "review.add"];
    const rules = ["codeRules.add", "codeRules.update", "codeRules.retire", "codeRules.promote"];

    for (const name of [...controls, ...work, ...rules, "vault.remove", "cleanup.run"]) {
      assert.match(refusalOf(name, { vault: "work" }), new RegExp(`^A user action can't run "${name.replace(".", "\\.")}": it `), name);
    }
  });

  it("refuses agent.get, which would show other vaults' grants and spend, and allows agent.list", () => {
    assert.match(refusalOf("agent.get", { id: "research", vault: "work" }), /every vault's grants and spend/);
    assert.equal(refusalOf("agent.list", { vault: "work" }), "");
  });

  it("refuses what an item, task, PBI, review, flow or run id addresses, saying why", () => {
    for (const name of ["item.close", "task.get", "task.setPriority", "pbi.read", "review.get", "flow.run", "run.events", "ref.read", "schedule.tick"]) {
      assert.match(refusalOf(name), new RegExp(`can't run "${name.replace(".", "\\.")}": it is addressed by .*another vault's`), name);
    }
  });

  it("refuses what reaches every vault or changes what they share", () => {
    for (const name of ["logs.read", "status.get", "deadletter.list", "agent.update", "vault.add", "operations.saveSettings"]) {
      assert.match(refusalOf(name), /every vault/, name);
    }
  });

  it("refuses an id input of an allowed built-in only when the script sets it", () => {
    assert.equal(refusalOf("task.list", { status: "open", pbi: null }), "");
    assert.equal(refusalOf("task.list", { pbi: "7" }), 'A user action can\'t set "pbi" on "task.list": it can point outside the action\'s vault.');
    assert.match(refusalOf("register.add", { context: { taskId: "RT-1" } }), /can't set "context"/);
  });

  it("refuses a built-in nobody listed", () => {
    const unlisted = { ...findAction("skill.list")!, name: "new.thing" };

    assert.equal(invokeRefusal(unlisted, PERSON, {}), 'A user action can\'t run "new.thing": it isn\'t listed for user actions.');
  });
});

describe("the names of an input", () => {
  it("lists nested names, a record's keys and values of any shape", () => {
    const node: z.ZodType = z.lazy(() => z.object({ children: z.array(node) }));
    const input = z.object({
      vault: z.string(),
      target: z.discriminatedUnion("kind", [z.object({ kind: z.literal("item"), itemId: z.string() }), z.object({ kind: z.literal("vault") })]).optional(),
      list: z.array(z.object({ id: z.string().nullable() })),
      options: z.record(z.string(), z.object({ run: z.number() })),
      free: z.unknown(),
      tree: node,
    });

    assert.deepEqual(inputNames(input), ["free", "free?", "list", "list.id", "options", "options.*", "options.*.run", "target", "target.itemId", "target.kind", "tree", "tree.children", "vault"]);
  });
});
