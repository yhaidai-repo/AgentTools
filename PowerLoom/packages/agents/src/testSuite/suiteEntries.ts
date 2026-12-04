import { createHash } from "node:crypto";
import type { TestCase } from "@powerloom/core";
import type { CaseResult } from "../autotest/models/CaseResult";
import type { PlannedCase } from "../autotest/models/PlannedCase";
import type { TestReport } from "../autotest/models/TestReport";
import type { SuiteEntries } from "./models/SuiteEntries";
import type { SuiteEntry } from "./models/SuiteEntry";
import type { SuiteEntryInput } from "./models/SuiteEntryInput";
import type { SuiteRunState } from "./models/SuiteRunState";
import type { SuiteSaveContext } from "./models/SuiteSaveContext";
import type { TestCaseDraftBody } from "./models/TestCaseDraftBody";
import { findSuiteCase, isCaseRef } from "./suiteCaseRefs";
import { repoOfCase } from "./suiteRepo";

const IDENTITY_LENGTH = 12;
const TC_REF = /^TC-\d+$/i;

// Every planned case of the report as the suite keeps it: a new case (identity = task + title + criterion, so a retried commit adds nothing), a saved case
// by its id (with the version the run read, and the change's reason), and, for each case that ran, its result. A regression sends results only: it changes no case.
export function suiteEntries(report: TestReport, state: SuiteRunState, context: SuiteSaveContext): SuiteEntries {
  const regression = state.scope.mode === "regression";
  const built = report.cases.map((planned, index) => entryOf(planned, index, { report, state, context, regression }));
  const unsaved = built.flatMap((entry, index) => (typeof entry === "string" ? [{ index, title: report.cases[index].title, reason: entry }] : []));

  return { entries: built.filter((entry): entry is SuiteEntry => typeof entry !== "string"), unsaved };
}

// The entry for one planned case, or the reason the suite can't keep it.
function entryOf(planned: PlannedCase, index: number, input: SuiteEntryInput): SuiteEntry | string {
  const repo = repoOfCase(planned.repo, input.state.scope.repos);

  if (repo === null) {
    return "the case names no repo and the run has several";
  }

  const saved = isCaseRef(planned.ref) ? findSuiteCase(input.state, repo, planned.ref) : null;

  if (isCaseRef(planned.ref) && saved === null) {
    return `${planned.ref} is not a saved case of ${repo}`;
  }

  const result = resultOf(planned, input);
  const draft = input.regression ? null : draftOf(planned, saved, repo, { input, ran: result?.verdict === "pass" || result?.verdict === "fail" });

  return typeof draft === "string" ? draft : { index, repo, saved, draft, result };
}

function resultOf(planned: PlannedCase, input: SuiteEntryInput): SuiteEntry["result"] {
  const found = input.report.results.find((result) => result.case === planned.title);

  return found ? resultBody(found, input.context) : null;
}

function resultBody(result: CaseResult, context: SuiteSaveContext): NonNullable<SuiteEntry["result"]> {
  return { verdict: result.verdict, date: context.date, build: context.build, runId: `RUN-${context.runId}`, bug: result.bug };
}

function draftOf(planned: PlannedCase, saved: TestCase | null, repo: string, run: { input: SuiteEntryInput; ran: boolean }): TestCaseDraftBody | string {
  if (saved) {
    return savedDraft(planned, saved, run.ran);
  }

  return planned.feature ? newDraft(planned, repo, run) : "the case names no feature";
}

function savedDraft(planned: PlannedCase, saved: TestCase, ran: boolean): TestCaseDraftBody {
  return {
    id: saved.id, feature: saved.feature, featureNotes: null, title: planned.title, criterion: planned.criterion, source: planned.source?.trim() || saved.source, steps: planned.steps,
    data: dataOf(planned.data), expected: planned.expected, origin: saved.origin === "hand" ? "agent" : saved.origin, identity: null, basedOn: saved.version, changeReason: planned.changeReason?.trim() || null, ran,
  };
}

function newDraft(planned: PlannedCase, repo: string, run: { input: SuiteEntryInput; ran: boolean }): TestCaseDraftBody | string {
  const source = sourceOf(planned);

  if (source === null) {
    return "the case names no source";
  }

  return {
    id: null, feature: planned.feature!, featureNotes: notesOfNewFeature(planned.feature!, repo, run.input.state), title: planned.title, criterion: planned.criterion, source, steps: planned.steps,
    data: dataOf(planned.data), expected: planned.expected, origin: TC_REF.test(planned.ref) ? "ado" : "agent", identity: identityOf(run.input.context.taskId, planned), basedOn: null, changeReason: null, ran: run.ran,
  };
}

// A case adopted from an ADO test case carries its TC-<id> in the source.
function sourceOf(planned: PlannedCase): string | null {
  const source = planned.source?.trim() ?? "";

  if (source === "") {
    return null;
  }

  return TC_REF.test(planned.ref) && !source.includes(planned.ref) ? `${source}; ${planned.ref}` : source;
}

// The block's feature notes, for a feature the repo has no note for yet (an existing feature keeps its own).
function notesOfNewFeature(feature: string, repo: string, state: SuiteRunState): string[] | null {
  const key = state.keys.find((entry) => entry.repo.toLowerCase() === repo.toLowerCase())?.key ?? repo;
  const exists = state.files.some((file) => file.repo.toLowerCase() === key.toLowerCase() && file.feature === feature);

  return exists || state.notesFound.length === 0 ? null : state.notesFound;
}

function dataOf(data: string): string | null {
  return data.trim() === "" || data.trim().toLowerCase() === "none" ? null : data;
}

function identityOf(taskId: string, planned: PlannedCase): string {
  return createHash("sha256").update(JSON.stringify([taskId, planned.title, planned.criterion])).digest("hex").slice(0, IDENTITY_LENGTH);
}
