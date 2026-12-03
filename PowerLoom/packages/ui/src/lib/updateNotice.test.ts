import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UpdateStatus } from "@powerloom/core";
import type { UpdateNoticeInput } from "../models/UpdateNoticeInput";
import { isUpdateActive, noticeKey, updateNotice } from "./updateNotice";

const LATEST = "2222222222222222222222222222222222222222";
const NOW = Date.parse("2026-11-28T12:00:00Z");
const MINUTE = 60_000;

function status(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    available: true,
    branch: "release",
    currentCommit: "1111111111111111111111111111111111111111",
    latestCommit: LATEST,
    latestVersion: null,
    commitsBehind: 2,
    releaseNotes: [{ heading: "2026-12-01", items: ["The backlog opens faster."] }],
    checkedAt: "2026-11-28T11:55:00Z",
    checkProblem: null,
    checkProblemSince: null,
    phase: "idle",
    message: null,
    phaseChangedAt: null,
    runsInProgress: 0,
    replacedEdits: [],
    newChoices: [],
    ...overrides,
  };
}

function input(overrides: Partial<UpdateNoticeInput> = {}): UpdateNoticeInput {
  return { status: status(), unreachableSinceMs: null, sawUpdate: false, laterCommit: null, laterProblem: null, nowMs: NOW, ...overrides };
}

describe("updateNotice", () => {
  it("offers an update the release branch has", () => {
    assert.deepEqual(updateNotice(input()), { kind: "available", latestCommit: LATEST, latestVersion: null, releaseNotes: [{ heading: "2026-12-01", items: ["The backlog opens faster."] }], newChoices: [] });
  });

  it("carries the version of the offered release", () => {
    const notice = updateNotice(input({ status: status({ latestVersion: "2026.12.3" }) }));

    assert.equal(notice.kind === "available" ? notice.latestVersion : null, "2026.12.3");
  });

  it("offers the choices the release adds with the update, for the popup to list", () => {
    const newChoices = [{ name: "devhub", title: "DevHub: agents run local app stacks, on this PC", kind: "host" }];
    const notice = updateNotice(input({ status: status({ newChoices }) }));

    assert.deepEqual(notice.kind === "available" ? notice.newChoices : null, newChoices);
  });

  it("offers the update with no choices when an older API sends none", () => {
    const older = { ...status(), newChoices: undefined } as unknown as UpdateStatus;
    const notice = updateNotice(input({ status: older }));

    assert.deepEqual(notice.kind === "available" ? notice.newChoices : null, []);
  });

  it("lists the choices again when a failed update is tried again", () => {
    const newChoices = [{ name: "searxng", title: "SearXNG: web search for agents", kind: "option" }];
    const notice = updateNotice(input({ status: status({ phase: "failed", message: "build failed", newChoices }) }));

    assert.deepEqual(notice.kind === "failed" ? notice.newChoices : null, newChoices);
  });

  it("offers the update without notes when an older API sends no release notes", () => {
    const older = { ...status(), releaseNotes: undefined } as unknown as UpdateStatus;

    assert.deepEqual(updateNotice(input({ status: older })), { kind: "available", latestCommit: LATEST, latestVersion: null, releaseNotes: [], newChoices: [] });
  });

  it("stays hidden while up to date, before any status, or after Later for the same release commit", () => {
    assert.equal(updateNotice(input({ status: status({ available: false, commitsBehind: 0 }) })).kind, "hidden");
    assert.equal(updateNotice(input({ status: null })).kind, "hidden");
    assert.equal(updateNotice(input({ laterCommit: LATEST })).kind, "hidden");
  });

  it("shows again when a newer release commit arrives after Later", () => {
    assert.equal(updateNotice(input({ laterCommit: "3333333" })).kind, "available");
  });

  it("keeps the last status while PowerLoom doesn't answer outside an update", () => {
    assert.equal(updateNotice(input({ unreachableSinceMs: NOW - 30 * MINUTE })).kind, "available");
  });

  it("lists the edits a deploy replaced in the updated notice, and none from an older API", () => {
    const replaced = [{ label: "Coordinator prompt", kept: "saved in history", href: "/agents/coordinator/config", at: "2026-11-28T11:58:00Z" }];
    const older = { ...status({ available: false }), replacedEdits: undefined } as unknown as UpdateStatus;

    assert.deepEqual(updateNotice(input({ status: status({ available: false, message: "Updated to 2222222.", replacedEdits: replaced }), sawUpdate: true })), { kind: "updated", message: "Updated to 2222222.", replacedEdits: replaced });
    assert.deepEqual(updateNotice(input({ status: older, sawUpdate: true })), { kind: "updated", message: null, replacedEdits: [] });
  });

  it("follows a requested update through the restart to updated", () => {
    assert.deepEqual(updateNotice(input({ status: status({ phase: "requested" }) })), { kind: "requested", checkedAt: "2026-11-28T11:55:00Z", checkProblem: null });
    assert.deepEqual(updateNotice(input({ status: status({ phase: "updating", runsInProgress: 2 }), sawUpdate: true })), { kind: "updating", runsInProgress: 2 });
    assert.equal(updateNotice(input({ sawUpdate: true, unreachableSinceMs: NOW - MINUTE })).kind, "restarting");
    assert.deepEqual(updateNotice(input({ status: status({ available: false, message: "Updated to 2222222." }), sawUpdate: true })), { kind: "updated", message: "Updated to 2222222.", replacedEdits: [] });
  });

  it("says PowerLoom isn't answering when a restart takes over ten minutes", () => {
    assert.equal(updateNotice(input({ sawUpdate: true, unreachableSinceMs: NOW - 9 * MINUTE })).kind, "restarting");
    assert.equal(updateNotice(input({ sawUpdate: true, unreachableSinceMs: NOW - 10 * MINUTE })).kind, "unreachable");
  });

  it("shows a failed update until Later", () => {
    assert.deepEqual(updateNotice(input({ status: status({ phase: "failed", message: "build failed" }) })), { kind: "failed", message: "build failed", newChoices: [] });
    assert.equal(updateNotice(input({ status: status({ phase: "failed" }), laterCommit: LATEST })).kind, "hidden");
  });

  it("says checks fail once they have failed for an hour, until Later for that problem", () => {
    const since = new Date(NOW - 61 * MINUTE).toISOString();
    const failing = status({ available: false, commitsBehind: 0, checkProblem: "git fetch failed", checkProblemSince: since });

    assert.deepEqual(updateNotice(input({ status: failing })), { kind: "check-failing", problem: "git fetch failed", since });
    assert.equal(updateNotice(input({ status: { ...failing, checkProblemSince: new Date(NOW - 59 * MINUTE).toISOString() } })).kind, "hidden");
    assert.equal(updateNotice(input({ status: failing, laterProblem: since })).kind, "hidden");
  });

  it("offers an available update before saying checks fail", () => {
    const since = new Date(NOW - 2 * 60 * MINUTE).toISOString();

    assert.equal(updateNotice(input({ status: status({ checkProblem: "git fetch failed", checkProblemSince: since }) })).kind, "available");
  });

  it("shows a failing check on a requested update", () => {
    assert.equal(updateNotice(input({ status: status({ phase: "requested", checkProblem: "offline" }) })).kind, "requested");
  });
});

describe("noticeKey", () => {
  it("tells a newer release, a new failure and a new failing check from the one closed", () => {
    const release = (latestCommit: string) => noticeKey({ kind: "available", latestCommit, latestVersion: null, releaseNotes: [], newChoices: [] });

    assert.notEqual(release("2222222"), release("3333333"));
    assert.equal(release("2222222"), noticeKey({ kind: "available", latestCommit: "2222222", latestVersion: null, releaseNotes: [], newChoices: [] }));
    assert.notEqual(noticeKey({ kind: "failed", message: "build failed", newChoices: [] }), noticeKey({ kind: "failed", message: "disk full", newChoices: [] }));
    assert.notEqual(noticeKey({ kind: "check-failing", problem: "offline", since: "2026-11-29T08:00:00Z" }), noticeKey({ kind: "check-failing", problem: "offline", since: "2026-11-29T10:00:00Z" }));
  });

  it("gives each stage of an update its own key, the same while it lasts", () => {
    assert.equal(noticeKey({ kind: "updating", runsInProgress: 2 }), noticeKey({ kind: "updating", runsInProgress: 0 }));
    assert.notEqual(noticeKey({ kind: "updating", runsInProgress: 0 }), noticeKey({ kind: "restarting" }));
  });
});

describe("isUpdateActive", () => {
  it("is true only while an update goes on", () => {
    assert.equal(isUpdateActive({ kind: "updating", runsInProgress: 0 }), true);
    assert.equal(isUpdateActive({ kind: "restarting" }), true);
    assert.equal(isUpdateActive({ kind: "unreachable" }), true);
    assert.equal(isUpdateActive({ kind: "hidden" }), false);
    assert.equal(isUpdateActive({ kind: "failed", message: null, newChoices: [] }), false);
  });
});
