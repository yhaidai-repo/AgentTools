import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CaseResult } from "@powerloom/core/src/models/autotest/CaseResult";
import { recordingCellOf } from "./recordingCell";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };

function resultWith(artifacts: string[]): CaseResult {
  return { case: "Login", criterion: "AC 1", verdict: "pass", observed: "ok", artifacts, bug: null };
}

describe("recordingCellOf", () => {
  it("links a video, shows a screenshot as a thumbnail that opens it and links a trace", () => {
    const cell = recordingCellOf(resultWith(["/recordings/powerloom-run-8238/login/video-1.webm", "/recordings/powerloom-run-8238/login/shots/after.png", "/recordings/powerloom-run-8238/login/trace.zip"]), 8238, HREFS);

    assert.equal(cell, "[video-1.webm](/runs/8238/recordings/login/video-1.webm), [![shots/after.png](/runs/8238/recordings/login/shots/after.png)](/runs/8238/recordings/login/shots/after.png), [trace.zip](/runs/8238/recordings/login/trace.zip)");
  });

  it("puts a file of another run behind that run's link, once for the run", () => {
    const cell = recordingCellOf(resultWith(["/recordings/powerloom-run-8100/login/video-1.webm", "/recordings/powerloom-run-8100/login/trace.zip"]), 8238, HREFS);

    assert.equal(cell, "[RUN-8100](/runs/8100#recordings): [video-1.webm](/runs/8100/recordings/login/video-1.webm), [trace.zip](/runs/8100/recordings/login/trace.zip)");
  });

  it("keeps the own run's files first and names no run for them", () => {
    const cell = recordingCellOf(resultWith(["/recordings/powerloom-run-8238/login/video-1.webm", "/recordings/powerloom-run-8100/login/video-1.webm"]), 8238, HREFS);

    assert.ok(cell.startsWith("[video-1.webm](/runs/8238/recordings/login/video-1.webm) · [RUN-8100]"));
  });

  it("shows only the file name of a path that is no recording, with markdown and table signs escaped", () => {
    const cell = recordingCellOf(resultWith(["/tmp/a|b_[c].png"]), 8238, HREFS);

    assert.equal(cell, "a\\|b\\_\\[c\\].png");
  });

  it("is empty for a result without files", () => {
    assert.equal(recordingCellOf(resultWith([]), 8238, HREFS), "");
  });
});
