import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { modelPickerOf } from "@powerloom/core/src/forms/modelPicker";
import { NEW_TASK_VALUES } from "@powerloom/core/src/forms/newTaskForm";
import { actionLabel } from "@powerloom/core/src/tasks/taskActions";
import type { NewPbiFormProps } from "../models/NewPbiFormProps";
import type { ScreenNode } from "../models/ScreenNode";
import { all, componentScreen, fieldNames, find, linkPort, namesOf, shown, textOf } from "../testing/componentScreen";
import { loadModule } from "../testing/moduleLoader";
import { BUG_FIELDS, PBI_FIELDS } from "../testing/newPbiScreen";

const TASK_FIELDS = ["title", "description", "type", "pbi", "pcCheckout", "repos", "file", "cron", "approval", "model"];

const task: NewPbiFormProps["task"] = { action: async () => ({ ok: true, message: "", values: NEW_TASK_VALUES }), values: NEW_TASK_VALUES, types: ["research", "planning"], repos: ["repo-one"], accept: ".txt", cancelHref: "/tasks", showSchedule: true, models: modelPickerOf({ research: "claude-opus-5-5" }) };
const props: NewPbiFormProps = { action: async () => ({ ok: true, message: "" }), searchParent: async () => [], accept: ".txt", cancelHref: "/pbis", note: "Creates a PBI", repos: ["repo-one"], task };

async function newPbiForm() {
  const screen = componentScreen();
  const { NewPbiForm } = loadModule(new URL("./NewPbiForm.tsx", import.meta.url), { react: screen.reactPort, "next/link": linkPort });
  const render = () => screen.render(createElement(NewPbiForm, props));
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
  };
}

function valueOf(nodes: ScreenNode[], name: string): unknown {
  const field = shown(nodes).find((node) => node.props.name === name);

  return field?.props.value ?? field?.props.defaultValue;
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
    await form.type("pbi", "102");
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
