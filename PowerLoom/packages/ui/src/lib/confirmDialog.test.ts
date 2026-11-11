import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { DialogRequest } from "../models/DialogRequest";
import type { ChoiceGroup } from "../models/ChoiceGroup";
import { chooseDialog, confirmDialog, listenForDialogs, noticeDialog } from "./confirmDialog";

const browser = globalThis as unknown as { window?: unknown };

afterEach(() => {
  listenForDialogs(null);
  delete browser.window;
});

describe("confirmDialog with a mounted host", () => {
  it("hands the host the question and resolves with its answer", async () => {
    const asked: DialogRequest[] = [];

    listenForDialogs((request) => {
      asked.push(request);
      request.resolve(false);
    });

    const accepted = await confirmDialog({ message: "Delete it?", confirmLabel: "Delete", isDanger: true });

    assert.equal(accepted, false);
    assert.equal(asked[0].isNotice, false);
    assert.equal(asked[0].options.confirmLabel, "Delete");
  });

  it("shows a notice as a window with OK only", async () => {
    const asked: DialogRequest[] = [];

    listenForDialogs((request) => {
      asked.push(request);
      request.resolve(true);
    });

    await noticeDialog("Done");

    assert.equal(asked[0].isNotice, true);
    assert.equal(asked[0].options.confirmLabel, "OK");
  });
});

describe("confirmDialog without a host", () => {
  it("falls back to the browser's confirm with the title and message", async () => {
    const shown: string[] = [];

    browser.window = {
      confirm: (text: string) => {
        shown.push(text);

        return true;
      },
    };

    const accepted = await confirmDialog({ title: "Delete?", message: "It goes." });

    assert.equal(accepted, true);
    assert.deepEqual(shown, ["Delete? It goes."]);
  });

  it("falls back to the browser's alert for a notice", async () => {
    const shown: string[] = [];

    browser.window = {
      alert: (text: string) => {
        shown.push(text);
      },
    };

    await noticeDialog("Done");

    assert.deepEqual(shown, ["Done"]);
  });
});

const groups: ChoiceGroup[] = [{ name: "how", legend: "Each step", mode: "one", options: [{ value: "continue", label: "Continues" }, { value: "start-over", label: "Starts over" }], initial: ["continue"], min: 1 }];

describe("chooseDialog", () => {
  it("resolves with what the host reports as chosen, and null when it is cancelled", async () => {
    listenForDialogs((request) => request.resolve(true, { how: ["start-over"] }));

    assert.deepEqual(await chooseDialog({ message: "Run again?", groups }), { how: ["start-over"] });

    listenForDialogs((request) => request.resolve(false));

    assert.equal(await chooseDialog({ message: "Run again?", groups }), null);
  });

  it("hands the host the groups, and without a host asks the browser and keeps the initial choices", async () => {
    const asked: DialogRequest[] = [];

    listenForDialogs((request) => {
      asked.push(request);
      request.resolve(true);
    });

    assert.deepEqual(await chooseDialog({ message: "Run again?", groups }), { how: ["continue"] });
    assert.equal(asked[0].options.groups?.[0].name, "how");

    listenForDialogs(null);
    browser.window = { confirm: () => true };

    assert.deepEqual(await chooseDialog({ message: "Run again?", groups }), { how: ["continue"] });
  });

  it("without a host cannot go ahead when a choice has to be made first, since the browser's confirm can't make it", async () => {
    const asked: string[] = [];
    const mustPick: ChoiceGroup[] = [{ name: "steps", legend: "Steps", mode: "many", options: [{ value: "plan", label: "Plan" }], initial: [], min: 1 }];

    browser.window = { confirm: (text: string) => (asked.push(text), true) };

    assert.equal(await chooseDialog({ message: "Run again?", groups: mustPick }), null);
    assert.deepEqual(asked, []);
  });
});
