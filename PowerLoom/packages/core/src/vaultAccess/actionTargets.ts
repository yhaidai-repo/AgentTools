import type { ActionTargets } from "../models/ActionTargets";
import type { OwnedRecord } from "../models/OwnedRecord";
import type { OwnerFamily } from "../models/OwnerFamily";
import { parsePbiReference } from "../pbiAdmin";

type Input = Record<string, unknown>;

// The actions that address a vault's records by id without naming the vault, and the inputs that hold the ids. A chat
// may run one only when every record it names is in a vault the chat may use. ref.read and read_attachment check their
// references themselves (refScopeOf, callerVaults), for agent runs too.
export const ACTION_TARGETS: Readonly<Record<string, ActionTargets>> = {
  "pbi.delete": pbiOf("adoId"),
  "pbi.close": pbiOf("adoId"),
  "pbi.reopen": pbiOf("adoId"),
  "pbi.saveRepos": pbiOf("adoId"),
  "pbi.update": pbiOf("adoId"),
  "pbi.saveBranch": pbiOf("adoId"),
  "pbi.saveSkills": pbiOf("adoId"),
  "pbi.userNotes.get": pbiOf("adoId"),
  "pbi.confluenceLink.add": pbiOf("adoId"),
  "pbi.confluenceLink.remove": pbiOf("adoId"),
  "pbi.confluenceLoad": pbiOf("adoId"),
  "pbi.attach": { records: (input) => [...pbis(input.adoId), ...items(input.itemId)] },
  "pbi.prepare": pbiOf("adoIds"),
  "pbi.plan": pbiOf("adoIds"),
  "pbi.get": { records: (input) => pbiLinks(input.link) },
  "pbi.create": { records: (input) => pbis(input.parentId), vaultFrom: "parentId" },
  "bug.report": { records: (input) => [...pbiLinks(input.parent), ...items(input.taskId)] },
  "testcase.list": pbiOf("pbiId"),
  "read_test_cases": pbiOf("pbiId"),
  "chat.open": { records: (input) => chatTargets(input.target) },
  "item.close": itemOf("itemId", "adoId"),
  "item.delete": itemOf("itemId", "adoId"),
  "finding.submit": itemOf("itemId", "adoId"),
  "task.rerun": itemOf("itemId", "adoId"),
  "task.edit": itemOf("itemId", "adoId"),
  "task.removeDependency": { records: (input) => [...items(input.itemId), ...items(input.dependencyId), ...pbis(input.adoId)] },
  "task.stop": itemOf("itemId"),
  "task.setPriority": itemOf("itemId"),
  "agent.run": itemOf("taskId"),
  "mail.reply": itemOf("taskId"),
  "review.delete": recordOf("PR", "prId"),
  "review.queue": recordOf("PR", "prId"),
  "review.close": recordOf("PR", "prId"),
  "review.answerComment": recordOf("COMMENT", "commentId"),
  "flow.delete": recordOf("FLOW", "id"),
  "flow.move": recordOf("FLOW", "id"),
  "flow.cancel": { records: (input) => executions(input.id) },
  "schedule.delete": recordOf("SCHEDULE", "id"),
  "schedule.tick": recordOf("SCHEDULE", "id"),
  "schedule.save": { records: (input) => recordsOf("SCHEDULE", input.id), vaultFrom: "id" },
};

function pbiOf(field: string): ActionTargets {
  return { records: (input) => pbis(input[field]) };
}

function itemOf(item: string, pbi?: string): ActionTargets {
  return { records: (input) => [...items(input[item]), ...(pbi ? pbis(input[pbi]) : [])] };
}

function recordOf(family: OwnerFamily, field: string): ActionTargets {
  return { records: (input) => recordsOf(family, input[field]) };
}

// One id, or a list of them; a missing or null one names nothing.
function recordsOf(family: OwnerFamily, value: unknown): OwnedRecord[] {
  const ids = Array.isArray(value) ? value : [value];

  return ids.filter((id) => typeof id === "string" || typeof id === "number").map((id) => ({ family, id: String(id) }));
}

function pbis(value: unknown): OwnedRecord[] {
  return recordsOf("PBI", value);
}

function items(value: unknown): OwnedRecord[] {
  return recordsOf("TASK", value);
}

// A link that isn't one names no PBI: the action itself answers that it isn't a PBI link.
function pbiLinks(value: unknown): OwnedRecord[] {
  return typeof value === "string" ? pbis(parsePbiReference(value)) : [];
}

// FX-<n> as the flow commands take it; the ownership check reads the digits.
function executions(value: unknown): OwnedRecord[] {
  return typeof value === "string" ? recordsOf("FX", value.replace(/^FX-/i, "")) : [];
}

function chatTargets(target: unknown): OwnedRecord[] {
  const { kind, adoId, itemId, prId, vault } = (target ?? {}) as Input;
  const byKind: Record<string, OwnedRecord[]> = { pbi: pbis(adoId), item: items(itemId), review: recordsOf("PR", prId), vault: recordsOf("VAULT", vault) };

  return byKind[String(kind)] ?? [];
}
