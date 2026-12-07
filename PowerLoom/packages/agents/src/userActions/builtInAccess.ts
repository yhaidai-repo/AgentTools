import type { BuiltInAccess } from "./models/BuiltInAccess";

const OWN_VAULT: BuiltInAccess = { kind: "ownVault" };
const SHARED_READ: BuiltInAccess = { kind: "sharedRead" };
const EVERY_VAULT = refused("it reaches every vault's data");
const SHARED_CHANGE = refused("it changes what every vault shares, so it can't be kept to the action's vault");
const ANY_DATABASE = refused("it queries whichever database the call names, which a user action's grant doesn't cover");
// Listing builds the vault's actions, which an action's own call must not start.
const LISTING = refused("it builds the vault's actions");
// What changes a security control or starts paid work nobody watches is a person's to do (user decision 2026-11-27).
const CONTROLS = refused("it changes a vault's settings or security controls");
// Mail that leaves PowerLoom is sent on a person's yes in a chat, never from a script.
const SENDS_MAIL = refused("it sends mail out of PowerLoom");
const STARTS_WORK = refused("it can start agent work that nobody asked for");
const CLEARS_VAULT = refused("it removes the vault or clears what it stores");
const AGENT_RULES = refused("it changes the rules the agents follow");
const WHOLE_AGENT = refused("it shows an agent's whole definition, with every vault's grants and spend");
const BY_PBI = byId("a PBI");
const BY_ITEM = byId("an item or task id");
const BY_REVIEW = byId("a review or review comment id");
const BY_FLOW = byId("a flow or execution id");
const BY_RUN = byId("a run id");
const BY_SCHEDULE = byId("a schedule id");

// Every built-in, and what a user action may do with it (A5 must-fix, 2026-11-27): only a vault input can be pinned to
// the action's vault, so whatever an id addresses is refused until the id's vault is checked here. A new built-in is
// refused until it is listed, and a new input of an allowed one fails the tests until someone reviewed it.
export const BUILT_IN_ACCESS: Readonly<Record<string, BuiltInAccess>> = {
  "pbi.list": OWN_VAULT,
  "pbi.create": without("parentId"),
  "pbi.sync": STARTS_WORK,
  "pbi.importNow": STARTS_WORK,
  "pbi.delete": BY_PBI,
  "pbi.close": BY_PBI,
  "pbi.reopen": BY_PBI,
  "pbi.get": BY_PBI,
  "pbi.read": BY_PBI,
  "pbi.update": BY_PBI,
  "pbi.saveRepos": BY_PBI,
  "pbi.saveBranch": BY_PBI,
  "pbi.saveSkills": BY_PBI,
  "pbi.prepare": BY_PBI,
  "pbi.plan": BY_PBI,
  "pbi.userNotes.get": BY_PBI,
  "pbi.attach": BY_PBI,
  "pbi.confluenceLink.add": BY_PBI,
  "pbi.confluenceLink.remove": BY_PBI,
  "pbi.confluenceLoad": BY_PBI,
  "bug.report": BY_PBI,
  "testcase.list": BY_PBI,
  "read_test_cases": BY_PBI,
  "read_attachment": byId("a PBI or task id"),
  "ref.read": byId("a reference to a PBI or item"),
  "chat.open": byId("a PBI, item or review id"),

  "task.list": without("pbi", "flowId", "executionId"),
  "task.create": STARTS_WORK,
  "task.get": BY_ITEM,
  "task.rerun": BY_ITEM,
  "task.stop": BY_ITEM,
  "task.edit": BY_ITEM,
  "task.setPriority": BY_ITEM,
  "task.removeDependency": BY_ITEM,
  "item.close": BY_ITEM,
  "item.delete": BY_ITEM,
  "finding.submit": BY_ITEM,
  "result.get": byId("a PBI, task or review id"),
  "result.versions": byId("a PBI, task or review id"),

  "review.list": OWN_VAULT,
  "review.add": STARTS_WORK,
  "review.addLocal": CONTROLS,
  "review.get": BY_REVIEW,
  "review.queue": BY_REVIEW,
  "review.close": BY_REVIEW,
  "review.delete": BY_REVIEW,
  "review.answerComment": BY_REVIEW,
  "review.createFixTask": BY_REVIEW,
  "pullRequests.sync": STARTS_WORK,

  "schedule.list": OWN_VAULT,
  "schedule.save": STARTS_WORK,
  "schedule.get": BY_SCHEDULE,
  "schedule.delete": BY_SCHEDULE,
  "schedule.tick": BY_SCHEDULE,

  "flow.list": OWN_VAULT,
  "flow.save": STARTS_WORK,
  "flow.executions": without("flowId"),
  "flow.get": BY_FLOW,
  "flow.execution": BY_FLOW,
  "flow.delete": BY_FLOW,
  "flow.move": BY_FLOW,
  "flow.run": BY_FLOW,
  "flow.cancel": BY_FLOW,
  "flow.rerun": BY_FLOW,
  "flow.startOver": BY_FLOW,

  "run.list": without("flowId", "executionId"),
  "run.get": BY_RUN,
  "run.events": BY_RUN,
  "tool.calls": without("run"),
  "usage.summary": OWN_VAULT,
  "estimates.calibration": OWN_VAULT,
  "workSchedule.read": OWN_VAULT,
  "workSchedule.forecast": OWN_VAULT,
  "workSchedule.save": OWN_VAULT,
  "access.list": OWN_VAULT,
  "failure.reports": OWN_VAULT,
  "failure.report": without("pbiId"),
  "problem.report": SENDS_MAIL,
  "problem.send": SENDS_MAIL,
  "mail.reply": SENDS_MAIL,

  "agent.list": OWN_VAULT,
  "agent.get": WHOLE_AGENT,
  "agent.global": SHARED_READ,
  "agent.framework": SHARED_READ,
  "agent.create": SHARED_CHANGE,
  "agent.update": SHARED_CHANGE,
  "agent.delete": SHARED_CHANGE,
  "agent.pause": SHARED_CHANGE,
  "agent.clearLimit": SHARED_CHANGE,
  "agent.run": SHARED_CHANGE,
  "agent.saveGlobal": SHARED_CHANGE,
  "agent.saveFramework": SHARED_CHANGE,

  "skill.list": SHARED_READ,
  "skill.get": SHARED_READ,
  "skill.create": SHARED_CHANGE,
  "skill.save": SHARED_CHANGE,
  "skill.restore": SHARED_CHANGE,
  "skill.remove": SHARED_CHANGE,
  "skill.folders.save": SHARED_CHANGE,

  "vault.notes": OWN_VAULT,
  "vault.usage": OWN_VAULT,
  "vault.registers": OWN_VAULT,
  "vault.trash": OWN_VAULT,
  "vault.trashRestore": OWN_VAULT,
  "vault.trashDelete": OWN_VAULT,
  "vault.capture": STARTS_WORK,
  "vault.remove": CLEARS_VAULT,
  "vault.add": SHARED_CHANGE,
  "register.add": without("context"),
  "register.close": without("context"),
  "www.create": without("context"),
  "www.update": without("context"),
  "fact.propose": without("context"),
  "fact.saveSettings": CONTROLS,
  "workHours.saveSettings": CONTROLS,
  "codeRules.check": OWN_VAULT,
  "codeRules.read": OWN_VAULT,
  "codeRules.add": AGENT_RULES,
  "codeRules.update": AGENT_RULES,
  "codeRules.retire": AGENT_RULES,
  "codeRules.promote": AGENT_RULES,
  "testSuite.check": OWN_VAULT,
  "testSuite.read": OWN_VAULT,
  "testSuite.add": AGENT_RULES,
  "testSuite.update": AGENT_RULES,
  "testSuite.retire": AGENT_RULES,

  "settings.get": OWN_VAULT,
  "repo.enable": CONTROLS,
  "repo.addLocal": CONTROLS,
  "repo.remove": CONTROLS,
  "repo.saveCommands": CONTROLS,
  "sandbox.saveSettings": CONTROLS,
  "sandbox.savePackageFeed": CONTROLS,
  "sandbox.removePackageFeed": CONTROLS,
  "browser.saveSettings": CONTROLS,
  "sensitive.saveSettings": CONTROLS,
  "cleanup.run": CLEARS_VAULT,
  "operations.saveSettings": SHARED_CHANGE,

  "deadletter.list": EVERY_VAULT,
  "deadletter.replay": SHARED_CHANGE,
  "deadletter.discard": SHARED_CHANGE,
  "deadletter.discardAll": SHARED_CHANGE,
  "status.get": EVERY_VAULT,
  "logs.read": EVERY_VAULT,
  "performance.read": EVERY_VAULT,
  "telemetry.logs": EVERY_VAULT,
  "traces.list": EVERY_VAULT,
  "trace.get": EVERY_VAULT,

  "sql.query": ANY_DATABASE,
  "sql.describe": ANY_DATABASE,
  "sql.databases": ANY_DATABASE,
  "actions.list": LISTING,
};

function without(...withoutInputs: string[]): BuiltInAccess {
  return { kind: "ownVault", withoutInputs };
}

function refused(reason: string): BuiltInAccess {
  return { kind: "refused", reason };
}

function byId(what: string): BuiltInAccess {
  return refused(`it is addressed by ${what}, which can be another vault's`);
}
