import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createElement } from "react";
import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";
import type { ScreenNode } from "../models/ScreenNode";
import { all, componentScreen, find, shown, textOf } from "../testing/componentScreen";
import { loadModule } from "../testing/moduleLoader";

// The search answers in a later turn; the panel shows it then.
const settle = () => new Promise((resolve) => setImmediate(resolve));

const PBIS: PbiChoice[] = [{ id: 210, title: "Report builder" }, { id: 102, title: "Export the report" }];

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

async function parentPanel(answer: (text: string) => Promise<PbiChoice[]> = async () => PBIS) {
  const screen = componentScreen();
  const searched: string[] = [];
  const search = (text: string) => (searched.push(text), answer(text));
  const { ParentPanel } = loadModule(new URL("./ParentPanel.tsx", import.meta.url), { react: screen.reactPort });
  const render = () => screen.render(createElement(ParentPanel, { search }));
  let nodes: ScreenNode[] = await render();

  const searchInput = () => find(nodes, "input", (input) => input.props.role === "combobox");
  const refresh = async () => { nodes = await render(); };

  return {
    searched,
    parent: () => all(nodes).find((node) => node.props.name === "parent")?.props.value,
    options: () => shown(nodes).filter((node) => node.props.role === "option").map(textOf),
    listbox: () => shown(nodes).find((node) => node.props.role === "listbox"),
    input: () => searchInput().props,
    problem: () => shown(nodes).filter((node) => node.props.className === "field-problem").map(textOf),
    typeQuickly(...texts: string[]) {
      for (const text of texts) {
        searchInput().props.onChange({ target: { value: text } });
      }
    },
    async elapse(ms: number) {
      mock.timers.tick(ms);
      await settle();
      await refresh();
    },
    async focus() {
      searchInput().props.onFocus();
      await settle();
      await refresh();
    },
    async rerender() {
      await refresh();
    },
    async press(key: string) {
      const event = { key, prevented: false, preventDefault() { event.prevented = true; } };

      searchInput().props.onKeyDown(event);
      await refresh();

      return event;
    },
    async clear() {
      find(nodes, "button", (button) => button.props["aria-label"] === "Clear the parent").props.onClick();
      await refresh();
    },
    chosenText: () => shown(nodes).filter((node) => node.props.className === "chip-field-chip").map(textOf),
  };
}

async function opened(panel: Awaited<ReturnType<typeof parentPanel>>, text = "rep") {
  panel.typeQuickly(text);
  await panel.rerender();
  await panel.elapse(200);
}

describe("the parent picker", () => {
  it("posts no parent until a PBI is chosen, and lists the latest PBIs on focus without waiting", async () => {
    const panel = await parentPanel();

    assert.equal(panel.parent(), "");

    await panel.focus();

    assert.deepEqual(panel.searched, [""]);
    assert.deepEqual(panel.options(), ["Report builder#210", "Export the report#102"]);
  });

  it("does not list the PBIs of the earlier text under new text while the next search is on its way", async () => {
    const panel = await parentPanel(async (text) => (text === "" ? PBIS : []));

    await panel.focus();

    assert.deepEqual(panel.options(), ["Report builder#210", "Export the report#102"]);

    panel.typeQuickly("E2E smoke");
    await panel.rerender();

    assert.equal(panel.listbox(), undefined);

    await panel.elapse(200);

    assert.deepEqual(panel.options(), []);
    assert.equal(textOf(panel.listbox()!), "No PBI matches");
  });

  it("searches 200 ms after the last keystroke, once, with the last text", async () => {
    const panel = await parentPanel();

    panel.typeQuickly("r", "re", "rep");
    await panel.elapse(199);

    assert.deepEqual(panel.searched, []);

    await panel.elapse(1);

    assert.deepEqual(panel.searched, ["rep"]);
  });

  it("chooses with the arrows and Enter, then shows the PBI's id and title and posts its id", async () => {
    const panel = await parentPanel();

    await opened(panel);
    await panel.press("ArrowDown");
    await panel.press("ArrowDown");

    const enter = await panel.press("Enter");

    assert.equal(enter.prevented, true);
    assert.equal(panel.parent(), 102);
    assert.deepEqual(panel.chosenText(), ["#102 Export the report×"]);
    assert.equal(panel.listbox(), undefined);
  });

  it("closes the list on Esc and leaves Enter alone while it is closed", async () => {
    const panel = await parentPanel();

    await opened(panel, "102");
    await panel.press("Escape");

    assert.equal(panel.listbox(), undefined);
    assert.equal((await panel.press("Enter")).prevented, false);
  });

  it("closes the list on Enter with nothing highlighted and lets the form submit", async () => {
    const panel = await parentPanel();

    await panel.focus();

    const enter = await panel.press("Enter");

    assert.equal(enter.prevented, false);
    assert.equal(panel.listbox(), undefined);
    assert.equal(panel.parent(), "");
  });

  it("clears the choice with the × button, and posts no parent again", async () => {
    const panel = await parentPanel();

    await opened(panel);
    await panel.press("ArrowDown");
    await panel.press("Enter");
    await panel.clear();

    assert.equal(panel.parent(), "");
    assert.deepEqual(panel.chosenText(), []);
  });
});

describe("the parent picker's typed text", () => {
  it("posts a whole number that was not picked as the parent id, without a problem", async () => {
    const panel = await parentPanel();

    await opened(panel, " 102 ");

    assert.equal(panel.parent(), "102");
    assert.deepEqual(panel.problem(), []);
  });

  it("posts the id of a #id or a pasted Azure DevOps link that was not picked", async () => {
    const hashed = await parentPanel();
    const linked = await parentPanel();

    await opened(hashed, "#102");
    await opened(linked, "https://dev.azure.com/org/Project/_workitems/edit/102");

    assert.equal(hashed.parent(), "102");
    assert.equal(linked.parent(), "102");
    assert.deepEqual(linked.problem(), []);
  });

  it("keeps other text visible, posts no parent and says to pick from the list", async () => {
    const panel = await parentPanel();

    await opened(panel, "rep");

    assert.equal(panel.input().value, "rep");
    assert.equal(panel.parent(), "");
    assert.deepEqual(panel.problem(), ["Pick a PBI from the list."]);
  });

  it("does not submit on Enter with nothing highlighted and other text typed: it says to pick and keeps the text", async () => {
    const panel = await parentPanel();

    await opened(panel, "rep");

    const enter = await panel.press("Enter");

    assert.equal(enter.prevented, true);
    assert.equal(panel.input().value, "rep");
    assert.equal(panel.listbox(), undefined);
    assert.deepEqual(panel.problem(), ["Pick a PBI from the list."]);
  });

  it("does not submit on Enter after Esc either, while other text stands", async () => {
    const panel = await parentPanel();

    await opened(panel, "rep");
    await panel.press("Escape");

    assert.equal((await panel.press("Enter")).prevented, true);
  });

  it("submits on Enter for a whole number, as the id, and for an empty field", async () => {
    const withNumber = await parentPanel();
    const empty = await parentPanel();

    await opened(withNumber, "102");
    await empty.focus();

    assert.equal((await withNumber.press("Enter")).prevented, false);
    assert.equal(withNumber.parent(), "102");
    assert.equal((await empty.press("Enter")).prevented, false);
    assert.equal(empty.parent(), "");
  });
});

describe("the parent picker's failures and accessibility", () => {
  it("says the search failed, quietly, when it is rejected", async () => {
    const panel = await parentPanel(async () => { throw new Error("down"); });

    await opened(panel);

    assert.equal(textOf(panel.listbox()!), "Search failed");
  });

  it("says nothing matched inside the list the input controls", async () => {
    const panel = await parentPanel(async () => []);

    await opened(panel);

    assert.equal(panel.input()["aria-controls"], panel.listbox()!.props.id);
    assert.equal(panel.listbox()!.props.id, "parent-choices");
    assert.equal(textOf(panel.listbox()!), "No PBI matches");
  });

  it("gives each option an id and points the input at the highlighted one", async () => {
    const panel = await parentPanel();

    await opened(panel);

    assert.equal(panel.input()["aria-activedescendant"], undefined);

    await panel.press("ArrowDown");
    await panel.press("ArrowDown");

    const ids = shown(panel.listbox() ? [panel.listbox()!] : []).filter((node) => node.props.role === "option").map((node) => node.props.id);

    assert.deepEqual(ids, ["parent-choice-210", "parent-choice-102"]);
    assert.equal(panel.input()["aria-activedescendant"], "parent-choice-102");
  });
});
