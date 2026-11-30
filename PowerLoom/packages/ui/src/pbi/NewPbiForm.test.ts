import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createElement } from "react";
import { modelPickerOf } from "@powerloom/core/src/forms/modelPicker";
import { NEW_TASK_VALUES } from "@powerloom/core/src/forms/newTaskForm";
import { actionLabel } from "@powerloom/core/src/tasks/taskActions";
import type { NewPbiFormProps } from "../models/NewPbiFormProps";
import type { ScreenNode } from "../models/ScreenNode";
import { all, componentScreen, fieldNames, find, linkPort, namesOf, shown, textOf } from "../testing/componentScreen";
import { loadModule } from "../testing/moduleLoader";
import { BUG_FIELDS, PBI_FIELDS } from "../testing/newPbiScreen";

// The PBI picker searches 200 ms after the last keystroke.
beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

const TASK_FIELDS = ["title", "description", "type", "pbi", "pcCheckout", "repos", "repos", "file", "cron", "approval", "model"];

const task: NewPbiFormProps["task"] = { action: async () => ({ ok: true, message: "", values: NEW_TASK_VALUES }), values: NEW_TASK_VALUES, scheduleZone: "UTC", types: ["research", "planning"], repos: ["repo-one", "repo-two"], accept: ".txt", cancelHref: "/tasks", models: modelPickerOf({ research: "claude-opus-5-5" }) };
const props: NewPbiFormProps = { action: async () => ({ ok: true, message: "" }), searchParent: async () => [], accept: ".txt", cancelHref: "/pbis", listCrumb: { label: "Backlog", href: "/pbis" }, vault: "synthetic", repos: ["repo-one", "repo-two"], task };

async function newPbiForm(over: Partial<NewPbiFormProps> = {}) {
  const screen = componentScreen();
  const { NewPbiForm } = loadModule(new URL("./NewPbiForm.tsx", import.meta.url), { react: screen.reactPort, "next/link": linkPort });
  const render = () => screen.render(createElement(NewPbiForm, { ...props, ...over }));
  let nodes: ScreenNode[] = await render();

  return {
    nodes: () => nodes,
    async press(...labels: string[]) {
      for (const label of labels) {
        find(nodes, "button", (button) => textOf(button) === label).props.onClick();
        nodes = await render();
      }
    },
    async type(name: string, value: string) {
      const field = shown(nodes).find((node) => node.props.name === name && node.props.onChange);

      assert.ok(field, `no ${name} field to type in`);
      field.props.onChange({ target: { value } });
      nodes = await render();
    },
    async submit() {
      find(nodes, "form", () => true).props.onSubmit({ preventDefault() {} });
      nodes = await render();
    },
    async typeInPicker(value: string) {
      find(nodes, "input", (input) => input.props.role === "combobox").props.onChange({ target: { value } });
      nodes = await render();
    },
    async typeInto(placeholder: string, value: string) {
      find(nodes, "input", (input) => input.props.placeholder === placeholder).props.onChange({ target: { value } });
      nodes = await render();
    },
    async choose(optionValue: unknown, value: string) {
      find(nodes, "select", (select) => optionsOf(select).includes(optionValue)).props.onChange({ target: { value } });
      nodes = await render();
    },
  };
}

function valueOf(nodes: ScreenNode[], name: string): unknown {
  const field = shown(nodes).find((node) => node.props.name === name);

  return field?.props.value ?? field?.props.defaultValue;
}

function optionsOf(select: ScreenNode): unknown[] {
  return select.children.map((option) => option.props.value);
}

function problems(nodes: ScreenNode[]): string[] {
  return shown(nodes).filter((node) => node.props.className === "field-problem").map(textOf);
}

describe("the New PBI form's type pills", () => {
  it("start on a PBI, with its description and acceptance criteria", async () => {
    const form = await newPbiForm();

    assert.deepEqual(fieldNames(form.nodes()), PBI_FIELDS);
    assert.equal(valueOf(form.nodes(), "type"), "Product Backlog Item");
  });

  it("show a bug's repro steps and results in place of the description and criteria", async () => {
    const form = await newPbiForm();

    await form.press("Bug");

    assert.deepEqual(fieldNames(form.nodes()), BUG_FIELDS);
    assert.equal(valueOf(form.nodes(), "type"), "Bug");
  });

  it("open the agent task form for Task, with only its fields in view", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.deepEqual(fieldNames(form.nodes()), TASK_FIELDS);
    assert.equal(find(form.nodes(), "a", (link) => textOf(link) === "Cancel").props.href, "/tasks");
    assert.ok(find(form.nodes(), "button", (button) => textOf(button) === "Create"));
  });

  it("keep what a bug and a PBI each say when switching between them", async () => {
    const form = await newPbiForm();

    await form.type("acceptanceCriteriaMd", "It saves");
    await form.press("Bug");
    await form.type("reproStepsMd", "Press save");
    await form.press("PBI");

    assert.equal(valueOf(form.nodes(), "acceptanceCriteriaMd"), "It saves");

    await form.press("Bug");

    assert.equal(valueOf(form.nodes(), "reproStepsMd"), "Press save");
  });
});

describe("the task form inside New PBI", () => {
  it("carries the title and description to the task form and back", async () => {
    const form = await newPbiForm();

    await form.type("descriptionMd", "Typed on the PBI");
    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "description"), "Typed on the PBI");

    await form.type("title", "Typed on the task");
    await form.type("description", "Changed on the task");
    await form.press("PBI");

    assert.equal(valueOf(form.nodes(), "title"), "Typed on the task");
    assert.equal(valueOf(form.nodes(), "descriptionMd"), "Changed on the task");

    await form.type("descriptionMd", "Changed on the PBI again");
    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "description"), "Changed on the PBI again");
  });

  it("starts a task from a bug's repro steps and results, as headed text", async () => {
    const form = await newPbiForm();

    await form.type("descriptionMd", "Typed on the PBI");
    await form.press("Bug");
    await form.type("reproStepsMd", "Press save");
    await form.type("actualResultMd", "An error shows");
    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "description"), "### Repro steps\n\nPress save\n\n### Actual result\n\nAn error shows");
  });

  it("starts from the PBI description for a bug that says nothing", async () => {
    const form = await newPbiForm();

    await form.type("descriptionMd", "Typed on the PBI");
    await form.press("Bug", "Task");

    assert.equal(valueOf(form.nodes(), "description"), "Typed on the PBI");
  });

  it("keeps edits of a bug's text as the task's own, leaving the bug and the PBI as they were", async () => {
    const form = await newPbiForm();

    await form.press("Bug");
    await form.type("reproStepsMd", "Press save");
    await form.press("Task");
    await form.type("description", "Find out why saving fails");
    await form.press("Bug");

    assert.equal(valueOf(form.nodes(), "reproStepsMd"), "Press save");

    await form.press("PBI");

    assert.equal(valueOf(form.nodes(), "descriptionMd"), "");

    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "description"), "Find out why saving fails");
  });

  it("keeps its type and PBI while another pill is chosen", async () => {
    const form = await newPbiForm();

    await form.press("Task", actionLabel("planning"));
    await form.typeInPicker("102");
    await form.press("Bug", "PBI", "Task");

    assert.deepEqual([valueOf(form.nodes(), "type"), valueOf(form.nodes(), "pbi")], ["planning", "102"]);
  });

  // Repos, files and model are the fields' own (uncontrolled): they last as long as the fields stay on the page.
  it("stays on the page, hidden, so its repos, files and model keep what was chosen", async () => {
    const form = await newPbiForm();

    await form.press("Task", "PBI");

    const names = namesOf(all(form.nodes()));

    assert.deepEqual(["repos", "file", "model"].filter((name) => names.includes(name)), ["repos", "file", "model"]);
    assert.deepEqual(fieldNames(form.nodes()), PBI_FIELDS);
  });

  it("keeps a title longer than a task takes, and says the limit", async () => {
    const form = await newPbiForm();
    const title = "a".repeat(130);

    await form.type("title", title);
    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "title"), title);
    assert.deepEqual(problems(form.nodes()), ["A task's title takes at most 120 characters; this one has 130."]);
  });
});

describe("the New PBI form's start", () => {
  it("opens on Task when the app says so, with the task fields in view", async () => {
    const screen = componentScreen();
    const { NewPbiForm } = loadModule(new URL("./NewPbiForm.tsx", import.meta.url), { react: screen.reactPort, "next/link": linkPort });
    const nodes = await screen.render(createElement(NewPbiForm, { ...props, startsAsTask: true }));

    assert.deepEqual(fieldNames(nodes), TASK_FIELDS);
  });
});

describe("New PBI's wording", () => {
  it("names the bug on the button and for an empty title", async () => {
    const form = await newPbiForm();

    await form.press("Bug");
    await form.submit();

    assert.ok(find(form.nodes(), "button", (button) => textOf(button) === "Create bug"));
    assert.deepEqual(problems(form.nodes()), ["Give the bug a title."]);
  });

  it("names the PBI on the button and for an empty title", async () => {
    const form = await newPbiForm();

    await form.submit();

    assert.ok(find(form.nodes(), "button", (button) => textOf(button) === "Create PBI"));
    assert.deepEqual(problems(form.nodes()), ["Give the PBI a title."]);
  });
});

function noteOf(nodes: ScreenNode[]): string {
  return textOf(find(nodes, "span", (node) => node.props.className === "form-footer-note"));
}

function buttonsOf(nodes: ScreenNode[], label: string): ScreenNode[] {
  return shown(nodes).filter((node) => node.tag === "button" && textOf(node) === label);
}

function crumbsOf(nodes: ScreenNode[]): string {
  return textOf(find(nodes, "nav", (node) => node.props["aria-label"] === "Breadcrumb"));
}

describe("New item's title, breadcrumb and footer", () => {
  it("are New item with the app's list first, whichever Item is chosen", async () => {
    const form = await newPbiForm();
    const heading = () => textOf(find(form.nodes(), "h1", () => true));

    for (const label of ["PBI", "Bug", "Task"]) {
      await form.press(label);

      assert.deepEqual([crumbsOf(form.nodes()), heading()], ["Backlog/New item", "New item"]);
    }
  });

  it("name the vault in the footer the same way for a PBI and a bug, with no per-app text, and say no Azure DevOps item only in a vault that has it", async () => {
    const form = await newPbiForm({ hasAdo: true });

    assert.equal(noteOf(form.nodes()), "Creates a PowerLoom PBI in synthetic · no Azure DevOps item");

    await form.press("Bug");

    assert.equal(noteOf(form.nodes()), "Creates a PowerLoom bug in synthetic · no Azure DevOps item");
  });

  it("say nothing of Azure DevOps in the footer of a vault without it", async () => {
    const form = await newPbiForm();

    assert.equal(noteOf(form.nodes()), "Creates a PowerLoom PBI in synthetic");

    await form.press("Bug");

    assert.equal(noteOf(form.nodes()), "Creates a PowerLoom bug in synthetic");
  });
});

describe("the task form's PBI picker", () => {
  it("is the parent's picker: a PBI is chosen from the list, or typed as an id, #id or pasted Azure DevOps link, and other text is not one", async () => {
    const form = await newPbiForm();

    await form.press("Task", actionLabel("planning"));

    assert.equal(find(form.nodes(), "input", (input) => input.props.role === "combobox").props.placeholder, "Search by title or id");
    assert.equal(valueOf(form.nodes(), "pbi"), "");

    await form.typeInPicker("102");

    assert.equal(valueOf(form.nodes(), "pbi"), "102");

    await form.typeInPicker("https://dev.azure.com/org/p/_workitems/edit/103");

    assert.equal(valueOf(form.nodes(), "pbi"), "103");
    assert.deepEqual(problems(form.nodes()), []);

    await form.typeInPicker("#104");

    assert.equal(valueOf(form.nodes(), "pbi"), "104");

    await form.typeInPicker("retries");

    assert.equal(valueOf(form.nodes(), "pbi"), "");
    assert.deepEqual(problems(form.nodes()), ["Pick a PBI from the list."]);
  });

  it("starts from a saved schedule's PBI as the chosen one, with its title", async () => {
    const form = await newPbiForm({ task: { ...task, values: { ...NEW_TASK_VALUES, type: "planning", pbi: "77", pbiTitle: "Retry the export" } } });

    await form.press("Task");

    assert.equal(valueOf(form.nodes(), "pbi"), 77);
    assert.ok(shown(form.nodes()).some((node) => node.props.className === "chip-field-chip" && textOf(node).startsWith("#77 Retry the export")));
  });
});

describe("the task form's PC checkout", () => {
  const checkouts = [{ label: "repo-one", path: "D:/Projects/repo-one" }, { label: "repo-one · bugfix/7-fix", path: "D:/Projects/repo-one/.claude/worktrees/fix" }, { label: "repo-two", path: "D:/Projects/repo-two" }];
  const checkoutField = (nodes: ScreenNode[]) => shown(nodes).find((node) => node.props.name === "pcCheckout");

  it("is a select of the checkouts PowerLoom knows with their worktrees, None first and Other path last", async () => {
    const form = await newPbiForm({ task: { ...task, pcCheckouts: checkouts } });

    await form.press("Task");

    const field = checkoutField(form.nodes())!;

    assert.equal(field.tag, "select");
    assert.deepEqual(field.children.map((option) => [option.props.value, textOf(option)]), [["", "None"], ["D:/Projects/repo-one", "repo-one"], ["D:/Projects/repo-one/.claude/worktrees/fix", "repo-one · bugfix/7-fix"], ["D:/Projects/repo-two", "repo-two"], ["other", "Other path…"]]);
  });

  it("shows a path typed before a refusal in the text input, and keeps a listed one selected", async () => {
    const typed = await newPbiForm({ task: { ...task, pcCheckouts: checkouts, values: { ...NEW_TASK_VALUES, pcCheckout: "D:/Projects/repo-one/.claude/worktrees/typed" } } });
    const listed = await newPbiForm({ task: { ...task, pcCheckouts: checkouts, values: { ...NEW_TASK_VALUES, pcCheckout: "D:/Projects/repo-two" } } });

    await typed.press("Task");
    await listed.press("Task");

    assert.equal(checkoutField(typed.nodes())!.tag, "input");
    assert.equal(checkoutField(typed.nodes())!.props.value, "D:/Projects/repo-one/.claude/worktrees/typed");
    assert.equal(checkoutField(listed.nodes())!.tag, "select");
    assert.equal(checkoutField(listed.nodes())!.props.value, "D:/Projects/repo-two");
  });

  it("stays a typed path with one hint where PowerLoom knows no checkout", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.equal(checkoutField(form.nodes())!.tag, "input");
    assert.ok(shown(form.nodes()).some((node) => node.tag === "small" && textOf(node).includes("add a local repository in Settings")));
  });
});

describe("the task form's Schedule", () => {
  const cronOf = (nodes: ScreenNode[]) => valueOf(nodes, "cron");
  const repeatOf = (nodes: ScreenNode[]) => find(nodes, "select", (select) => optionsOf(select).includes("weekdays"));

  it("offers Once, now first and the presets of Flow's Schedule trigger, posting no cron until one is chosen", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.deepEqual(optionsOf(repeatOf(form.nodes())), ["off", "daily", "weekdays", "weekly", "hours", "custom"]);
    assert.deepEqual(repeatOf(form.nodes()).children.map(textOf), ["Once, now", "Every day", "Weekdays", "Every week", "Every N hours", "Custom"]);
    assert.equal(cronOf(form.nodes()), "");
    assert.equal(noteOf(form.nodes()), "Creates one task now");
  });

  it("posts the cron of a preset, and turns the footer into Save schedule", async () => {
    const form = await newPbiForm();

    await form.press("Task");
    await form.choose("weekdays", "weekdays");

    assert.equal(cronOf(form.nodes()), "0 9 * * 1-5");
    assert.ok(shown(form.nodes()).some((node) => node.tag === "span" && textOf(node) === "At"));
    assert.equal(noteOf(form.nodes()), "Saves a schedule");
    assert.equal(buttonsOf(form.nodes(), "Save schedule").length, 1);
    assert.ok(fieldNames(form.nodes()).includes("enabled"));
  });

  it("builds a weekly day and every N hours from a time, and goes back to one task now", async () => {
    const form = await newPbiForm();

    await form.press("Task");
    await form.choose("weekly", "weekly");
    await form.choose(3, "3");

    assert.equal(cronOf(form.nodes()), "0 9 * * 3");

    await form.choose("hours", "hours");
    await form.choose(12, "12");

    assert.equal(cronOf(form.nodes()), "0 9/12 * * *");

    await form.choose("off", "off");

    assert.equal(cronOf(form.nodes()), "");
    assert.equal(noteOf(form.nodes()), "Creates one task now");
  });

  it("keeps a Custom cron as typed and says it ticks more often than every 15 minutes", async () => {
    const form = await newPbiForm();

    await form.press("Task");
    await form.choose("custom", "custom");
    await form.typeInto("0 9 * * 1-5", "*/5 * * * *");

    assert.equal(cronOf(form.nodes()), "*/5 * * * *");
    assert.equal(shown(form.nodes()).some((node) => textOf(node).includes("at least 15 minutes apart")), true);
  });
});

describe("the task form's Approval and flow", () => {
  const flow = { name: "Demo flow", approval: "auto" as const, scheduleHref: "/?flow=FL-1" };

  it("shows Approval with no flow chosen", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.ok(fieldNames(form.nodes()).includes("approval"));
  });

  it("hides Approval and the schedule for a flow, says the flow's approval mode once, and links its schedule", async () => {
    const form = await newPbiForm({ task: { ...task, flow } });

    await form.press("Task");

    assert.equal(fieldNames(form.nodes()).includes("approval"), false);
    assert.equal(fieldNames(form.nodes()).includes("cron"), false);
    assert.equal(find(form.nodes(), "a", (link) => textOf(link) === "Approval: Auto, set on the flow.").props.href, "/?flow=FL-1");
    assert.equal(find(form.nodes(), "a", (link) => textOf(link) === "To run this flow on a timetable, set its Schedule trigger.").props.href, "/?flow=FL-1");
  });

  it("makes the footer say what the button does: it creates the task and runs the flow", async () => {
    const form = await newPbiForm({ task: { ...task, flow } });

    await form.press("Task");

    assert.equal(noteOf(form.nodes()), "Creates the task and runs Demo flow");
    assert.equal(buttonsOf(form.nodes(), "Create and run").length, 1);
  });

  it("puts the app's flow picker right under the Item panel, there from the first Task click", async () => {
    const picker = createElement("div", { className: "flow-picker panel new-pbi-side" });
    const form = await newPbiForm({ taskIntro: picker });
    const panelsOf = () => shown(form.nodes()).filter((node) => String(node.props.className ?? "").includes("new-pbi-side"));

    assert.equal(panelsOf().some((node) => node.props.className.includes("flow-picker")), false);

    await form.press("Task");

    assert.deepEqual(panelsOf().slice(0, 2).map((node) => node.props.className), ["panel new-pbi-side", "flow-picker panel new-pbi-side"]);
    assert.ok(textOf(panelsOf()[0]).startsWith("Item"));
  });
});

describe("the Repositories chosen when the form opens", () => {
  const chosenRepos = (nodes: ScreenNode[]) => shown(nodes).filter((node) => node.props.name === "repo").map((node) => node.props.value);
  const noteIn = (nodes: ScreenNode[]) => shown(nodes).filter((node) => node.props.className === "hint").map(textOf).filter((text) => text.includes("chosen for you"));

  it("chooses the vault's only enabled repository and says why", async () => {
    const form = await newPbiForm({ repos: ["repo-one"] });

    assert.deepEqual(chosenRepos(form.nodes()), ["repo-one"]);
    assert.deepEqual(noteIn(form.nodes()), ["Your only enabled repository is chosen for you; switch it off to work without it."]);
  });

  it("chooses none and says nothing when there are several to pick from", async () => {
    const form = await newPbiForm();

    assert.deepEqual(chosenRepos(form.nodes()), []);
    assert.deepEqual(noteIn(form.nodes()), []);
  });

  it("lets the person switch the only repository off", async () => {
    const form = await newPbiForm({ repos: ["repo-one"] });

    await form.press("repo-one");

    assert.deepEqual(chosenRepos(form.nodes()), []);
  });

  it("chooses the only repository on the task form too, where its checkbox is ticked", async () => {
    const form = await newPbiForm({ task: { ...task, repos: ["repo-one"], values: { ...NEW_TASK_VALUES, repos: ["repo-one"] } } });

    await form.press("Task");

    const box = shown(form.nodes()).find((node) => node.props.name === "repos");

    assert.equal(box!.props.defaultChecked, true);
    assert.equal(noteIn(form.nodes()).length, 1);
  });
});

describe("the task form's wording", () => {
  const labelOf = (nodes: ScreenNode[], start: string) => shown(nodes).filter((node) => node.props.className === "field-label").map(textOf).find((text) => text.startsWith(start));

  it("calls the list of what the agent does Agent work, so Task means only the Item", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.equal(labelOf(form.nodes(), "Agent work"), "Agent work what the agent does");
    assert.equal(labelOf(form.nodes(), "Type"), undefined);
  });

  it("explains Ask by the plan only for a planning task", async () => {
    const form = await newPbiForm();

    await form.press("Task");

    assert.match(labelOf(form.nodes(), "Approval")!, /reviews the result/);

    await form.press(actionLabel("planning"));

    assert.match(labelOf(form.nodes(), "Approval")!, /approves the plan before implementation/);

    await form.press(actionLabel("research"));

    assert.doesNotMatch(labelOf(form.nodes(), "Approval")!, /plan/);
  });
});
