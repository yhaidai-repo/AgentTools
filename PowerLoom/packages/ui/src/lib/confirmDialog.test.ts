import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { DialogRequest } from "../models/DialogRequest";
import { confirmDialog, listenForDialogs, noticeDialog } from "./confirmDialog";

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
