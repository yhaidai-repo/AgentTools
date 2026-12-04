import type { AgentDeps } from "../models/AgentDeps";
import type { TestReport } from "../autotest/models/TestReport";
import type { SavedSuiteCases } from "./models/SavedSuiteCases";
import type { SuiteEntry } from "./models/SuiteEntry";
import type { SuiteSaving } from "./models/SuiteSaving";
import type { SuiteRunState } from "./models/SuiteRunState";
import type { SuiteSaveContext } from "./models/SuiteSaveContext";
import { postTestCases } from "./postTestCases";
import { suiteChangesOf } from "./suiteChangesOf";
import { suiteEntries } from "./suiteEntries";
import { suiteIdOfEntry } from "./suiteIdOfEntry";


// The API takes at most this many cases and results in a call.
const CALL_SIZE = 50;

// Saves a run's cases to the repo's suite through the API, then their results (a result names the case by the id the first call answered). The first call is a
// save per repo, at most 50 cases at a time; a refused case or a failed call leaves the rest saved and is reported, so the report is written whatever the vault answers.
export async function saveSuiteCases(deps: SuiteSaving["deps"], report: TestReport, state: SuiteRunState, context: SuiteSaveContext, fetcher: typeof fetch = fetch): Promise<SavedSuiteCases> {
  const { entries, unsaved } = suiteEntries(report, state, context);
  const saving: SuiteSaving = { deps, fetcher, ids: new Map(), refused: new Map(unsaved.map((entry) => [entry.index, entry.reason])), problems: [] };

  for (const repo of new Set(entries.map((entry) => entry.repo))) {
    await saveRepo(saving, repo, entries.filter((entry) => entry.repo === repo));
  }

  const ids = report.cases.map((_, index) => suiteIdOfEntry(state, entries.find((entry) => entry.index === index), saving.ids.get(index)));
  const problems = [...saving.problems, ...[...saving.refused].map(([index, reason]) => `"${report.cases[index].title}": ${reason}`)];

  return { ids, saved: problems.length === 0, problem: problems.length === 0 ? null : problems.join("; "), changes: suiteChangesOf(report, entries, saving.ids, saving.refused, state) };
}

async function saveRepo(saving: SuiteSaving, repo: string, entries: SuiteEntry[]): Promise<void> {
  for (const chunk of chunks(entries.filter((entry) => entry.draft !== null))) {
    await saveCases(saving, repo, chunk);
  }

  for (const entry of entries.filter((candidate) => candidate.saved !== null && candidate.draft === null)) {
    saving.ids.set(entry.index, entry.saved!.id);
  }

  for (const chunk of chunks(entries.filter((entry) => entry.result !== null && saving.ids.has(entry.index)))) {
    await saveResults(saving, repo, chunk);
  }
}

async function saveCases(saving: SuiteSaving, repo: string, entries: SuiteEntry[]): Promise<void> {
  const answer = await postTestCases(saving.deps.powerloomUrl, saving.deps.docsVaultName, { repo, cases: entries.map((entry) => entry.draft!), results: [] }, saving.fetcher);

  if (!answer.ok) {
    saving.problems.push(`the suite of ${repo} took no case: ${answer.error}`);

    return;
  }

  for (const [index, id] of answeredIds(entries, answer.value.ids)) {
    saving.ids.set(index, id);
  }

  for (const refusal of answer.value.refused ?? []) {
    saving.refused.set(entries[refusal.index]?.index ?? refusal.index, refusal.reason);
  }
}

async function saveResults(saving: SuiteSaving, repo: string, entries: SuiteEntry[]): Promise<void> {
  const results = entries.map((entry) => ({ ...entry.result!, id: saving.ids.get(entry.index)!, identity: null }));
  const answer = await postTestCases(saving.deps.powerloomUrl, saving.deps.docsVaultName, { repo, cases: [], results }, saving.fetcher);

  if (!answer.ok) {
    saving.problems.push(`the suite of ${repo} took no result: ${answer.error}`);

    return;
  }

  for (const refusal of answer.value.refusedResults ?? []) {
    saving.problems.push(`result of ${saving.ids.get(entries[refusal.index]?.index ?? -1) ?? "a case"}: ${refusal.reason}`);
  }
}

// The report position and id of each case the API gave an id (a refused case has none).
function answeredIds(entries: SuiteEntry[], ids: (string | null)[]): [number, string][] {
  return entries.flatMap((entry, position) => (ids[position] ? [[entry.index, ids[position]!] as [number, string]] : []));
}

function chunks<T>(items: T[]): T[][] {
  return Array.from({ length: Math.ceil(items.length / CALL_SIZE) }, (_, position) => items.slice(position * CALL_SIZE, (position + 1) * CALL_SIZE));
}
