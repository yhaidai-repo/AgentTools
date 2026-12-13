import type { AdoSettings } from "@powerloom/core/src/models/AdoSettings";
import type { PbiPageData } from "@powerloom/core/src/models/PbiPageData";
import type { PbiPageActions } from "../../models/PbiPageActions";
import type { PbiPageHrefs } from "../../models/PbiPageHrefs";
import type { PbiPageParts } from "../../models/PbiPageParts";
import type { TaskHrefs } from "../../models/TaskHrefs";

export const ADO: AdoSettings = { enabled: true, orgUrl: "https://dev.azure.com/org", project: "proj", team: "team", user: "me@example.com", pat: "token" };

const noAction = async () => ({ ok: true, message: "" });

export const ACTIONS: PbiPageActions = {
  addAttachment: noAction,
  saveRepos: noAction,
  saveSkills: noAction,
  saveBranch: noAction,
  saveUserNotes: noAction,
  addConfluenceLink: noAction,
  prepare: noAction,
  plan: noAction,
  close: noAction,
  reopen: noAction,
  deletePbi: noAction,
  loadFromConfluence: noAction,
  removeConfluenceLink: noAction,
};

export const PARTS: PbiPageParts = { accept: "*" };

// Addresses on a host of the app's own, as a test's stand-in for each app's routes.
export function hrefsOf(root: string): PbiPageHrefs {
  const task = {
    run: (runId: number) => `${root}/runs/${runId}`,
    task: (item: { id: string }) => `${root}/tasks/${item.id}`,
    pbi: (adoId: number) => `${root}/pbis/${adoId}`,
    execution: (executionId: string) => `${root}/executions/${executionId}`,
    note: () => null,
    doc: () => null,
  } as unknown as TaskHrefs;

  return { task, attachment: (adoId, id) => `${root}/pbis/${adoId}/attachments/${id}`, crumbs: (adoId) => [{ label: "List", href: root }, { label: `PBI-${adoId}` }] };
}

interface FixtureOptions {
  ado?: AdoSettings | null;
  parentId?: number | null;
  workBranch?: string | null;
  workBaseBranch?: string | null;
}

export function pageDataOf({ ado = ADO, parentId = null, workBranch = null, workBaseBranch = null }: FixtureOptions = {}): PbiPageData {
  const pbi = {
    adoId: 7, vault: "demo", source: "ado", type: "Product Backlog Item", title: "Order archive", pipelineStatus: "refined", closedByUser: false, adoState: "Active",
    descriptionMd: "Describe it.", acceptanceCriteriaMd: null, extraFieldsMd: "Area path: proj", confluencePages: [], flowExecutions: [], skills: [], skillsEditedAt: null,
    iterationPath: null, priority: null, assignedTo: null, vaultPath: null, parentId, workBranch, workBaseBranch,
  };
  const detail = { pbi, items: [], attachments: [], runs: [], usage: { runs: 0, tokens: 0, durationMs: 0, workingMs: 0, costUsd: 0, accountingComplete: true }, drafts: [], repos: [{ name: "Api", source: "user-confirmed", questionId: null }], refinement: null, plan: null, design: null, estimate: null, planned: null, createdBy: null, parent: null, bug: null, children: [] };

  return { detail, ado, stations: [], changedAt: new Date("2026-12-01T10:00:00Z"), waiting: 0, repoCatalog: ["Api", "Web"], resultSets: [], userNotes: { text: "My own notes", problem: null } } as unknown as PbiPageData;
}
