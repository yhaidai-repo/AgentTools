import { DEMONSTRATION_TASK_TYPE } from "../demonstrations/taskInput";
import { parseStartCookies } from "../demonstrations/request";
import type { ApprovalMode } from "../models/ApprovalMode";
import type { TaskFormValues } from "../models/TaskFormValues";
import { formText } from "./formFields";
import { submittedTestSuite, testSuiteOfForm } from "./testSuiteForm";

// A new task: one task now, or a schedule once a cron is filled in.
export const NEW_TASK_VALUES: TaskFormValues = { type: "research", title: "", description: "", pbi: "", repos: [], scheduleId: null, cron: "", enabled: true };

// A task created with files the backend refused: it stays, so the user attaches them on its page instead of creating it
// again.
export function filesNotAttachedMessage(taskId: string, error: string): string {
  return `${taskId} was created, but its files weren't attached: ${error} Attach them on its page.`;
}

// The New task form's fields as task_create and schedule_save take them, shared by Management's and Flow's actions.
export function newTaskFromForm(form: FormData) {
  const testSuite = testSuiteOfForm(form);
  const repos = form.getAll("repos").map(String).filter(Boolean);

  return {
    type: formText(form, "type") ?? "",
    title: formText(form, "title") ?? "",
    description: formText(form, "description") ?? "",
    pbi: formText(form, "pbi"),
    repos: repos.length === 0 && testSuite?.repo ? [testSuite.repo] : repos,
    demonstration: guideInputs(form),
    testSuite,
    model: formText(form, "model"),
    pcCheckout: formText(form, "pcCheckout"),
  };
}

// The Approval pills: auto only when chosen, else ask.
export function formApproval(form: FormData): ApprovalMode {
  return formText(form, "approval") === "auto" ? "auto" : "ask";
}

// The form as it was sent, untrimmed: what the user sees again after a refusal.
export function submittedTaskValues(form: FormData): TaskFormValues {
  const text = (name: string) => String(form.get(name) ?? "");
  const scheduleId = formText(form, "scheduleId");

  return {
    guideInputs: Object.fromEntries([...form.entries()].filter(([key]) => key.startsWith("guide")).map(([key, value]) => [key, String(value)])),
    type: text("type"),
    title: text("title"),
    description: text("description"),
    pbi: text("pbi"),
    repos: form.getAll("repos").map(String).filter(Boolean),
    scheduleId: scheduleId === null ? null : Number(scheduleId),
    cron: text("cron"),
    enabled: form.get("enabled") === "on",
    approval: formApproval(form),
    model: text("model"),
    pcCheckout: text("pcCheckout"),
    suite: submittedTestSuite(form),
  };
}

// The demonstration form's fields as task_create takes them; PowerLoom checks them and writes the task's input block.
// Null without the form: the description's own input block is checked instead.
function guideInputs(form: FormData) {
  if (formText(form, "type") !== DEMONSTRATION_TASK_TYPE || !form.has("guideMode")) {
    return null;
  }

  const value = (key: string) => String(form.get(key) ?? "").trim();
  const list = (key: string) => value(key).split(",").map(v => v.trim()).filter(Boolean);

  return {
    mode: value("guideMode"), url: value("guideUrl"),
    allowedOrigins: list("guideOrigins").length ? list("guideOrigins") : undefined,
    branch: value("guideBranch"), services: list("guideServices"),
    audience: value("guideAudience"), environment: value("guideEnvironment"), permittedActions: value("guideActions"),
    data: value("guideData"), owner: value("guideOwner"), release: value("guideRelease"), maskSelectors: list("guideMasks"), sensitiveTypes: list("guideSensitive"), startCookies: parseStartCookies(value("guideCookies")), destination: guideDestination(value),
  };
}

function guideDestination(value: (key: string) => string) {
  const action = value("guidePublishAction");

  if (action === "create") {
    return { action, site: value("guideSite"), space: value("guideSpace"), title: value("guidePageTitle"), parentId: value("guidePageId") };
  }

  if (action === "update") {
    return { action, site: value("guideSite"), space: value("guideSpace"), title: value("guidePageTitle"), pageId: value("guidePageId"), version: Number(value("guidePageVersion")), sections: value("guideSections") };
  }

  return { action: "unspecified" };
}
