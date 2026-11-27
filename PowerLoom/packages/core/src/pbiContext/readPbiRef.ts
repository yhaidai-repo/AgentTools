import { design, refinement, workItem, type PowerLoomDb } from "@powerloom/db";
import { desc, eq } from "drizzle-orm";
import type { ParsedRef } from "../models/ParsedRef";
import { estimateStageLine } from "../estimateStageLine";
import { latestPbiEstimate } from "../pbiEstimates";
import { latestBuild } from "../implementation/latestBuild";
import { latestPlan } from "../planning/latestPlan";
import { buildPbiContext } from "./buildPbiContext";
import { refJson } from "./refJson";
import { buildView, planView } from "./snapshotViews";

// PBI-<id>: the PBI's own context; PBI-<id>:<version>: its latest refinement, plan, build, design (history from before
// planning replaced it) or estimate.
export function readPbiRef(db: PowerLoomDb, backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const adoId = Number(ref.id);

  return ref.version ? readPbiVersion(db, adoId, ref.version) : readPbiContext(db, backlogMount, adoId);
}

async function readPbiContext(db: PowerLoomDb, backlogMount: string, adoId: number): Promise<string | null> {
  const [row] = await db.select().from(workItem).where(eq(workItem.adoId, adoId));

  return row ? buildPbiContext(db, backlogMount, row) : null;
}

async function readPbiVersion(db: PowerLoomDb, adoId: number, version: string): Promise<string | null> {
  const row = await VERSION_READERS[version](db, adoId);

  return row ? refJson(row) : null;
}

const VERSION_READERS: Record<string, (db: PowerLoomDb, adoId: number) => Promise<object | null>> = {
  refinement: latestRefinement,
  plan: latestPlanView,
  build: latestBuildView,
  design: latestDesign,
  estimate: latestEstimateView,
};

// The estimate columns are history (pbi_estimate holds the estimates since 2026-10-18): left out, so nobody reads a stale one.
async function latestRefinement(db: PowerLoomDb, adoId: number): Promise<object | null> {
  const [row] = await db.select().from(refinement).where(eq(refinement.pbiId, adoId)).orderBy(desc(refinement.version)).limit(1);

  if (!row) {
    return null;
  }

  const { estHours: _hours, estimateBasis: _basis, ...rest } = row;

  return rest;
}

async function latestEstimateView(db: PowerLoomDb, adoId: number): Promise<object | null> {
  const latest = await latestPbiEstimate(db, adoId);

  if (!latest?.stages) {
    return latest;
  }

  return { ...latest, stages: latest.stages.map(estimateStageLine) };
}

async function latestPlanView(db: PowerLoomDb, adoId: number): Promise<object | null> {
  const latest = await latestPlan(db, adoId);

  return latest ? planView(latest) : null;
}

async function latestBuildView(db: PowerLoomDb, adoId: number): Promise<object | null> {
  const latest = await latestBuild(db, adoId);

  return latest ? buildView(latest) : null;
}

async function latestDesign(db: PowerLoomDb, adoId: number): Promise<object | null> {
  const [row] = await db.select().from(design).where(eq(design.pbiId, adoId)).orderBy(desc(design.version)).limit(1);

  if (!row) {
    return null;
  }

  const { estHumanH: _human, estAgentH: _agent, complexity: _complexity, confidence: _confidence, estimateBasis: _basis, ...rest } = row;

  return rest;
}
