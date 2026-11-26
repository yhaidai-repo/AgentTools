import type { ResolvedRef } from "@agenttools/runtime";
import type { AgentDeps } from "../models/AgentDeps";
import { locatePcCheckout } from "./locatePcCheckout";
import type { BranchSource } from "./models/BranchSource";
import type { BranchSourceRequest } from "./models/BranchSourceRequest";
import type { PcCheckout } from "./models/PcCheckout";
import type { PcEdits } from "./models/PcEdits";
import { withRunnerWorktreeEdits } from "./runnerWorktreeSnapshot";
import { snapshotNotes } from "./snapshotNotes";
import { SNAPSHOT_SCREEN } from "./snapshotScreen";

type Deps = Pick<AgentDeps, "repoCache" | "repoCacheRoot" | "worktreeLeases" | "pcCheckouts">;
type PcBranch = { checkout: PcCheckout; head: string };
type PcRead = { pc: PcBranch; note: null } | { pc: null; note: string | null };

/** Where a review or a build reads the branch with Read PC checkouts ticked (user decision 2026-11-26: the newer by ancestry). PowerLoom's copy is read as the repo tools
 *  read it (its clone, or origin); the PC checkout the task names is fetched read-only. The one whose commits include the other's wins, the PC's on a tie; when they
 *  diverged, PowerLoom's is read with a warning. Uncommitted edits of the winner's checkout are read as a snapshot commit, unless `pcEdits` leaves a winning PC
 *  checkout's edits in its folder for a builder that builds the folder itself (then its head is answered). Null when neither has the branch. The repo is held by the caller. */
export async function readBranchSource(deps: Deps, request: BranchSourceRequest, runner: ResolvedRef | null, pcEdits: PcEdits = "snapshot"): Promise<BranchSource | null> {
  const read = await readPcBranch(deps, request);
  const skipped = read.note === null ? [] : [read.note];

  if (read.pc === null) {
    return runner === null ? null : withNotes(await withRunnerWorktreeEdits(deps, request, runner.commit), skipped);
  }

  if (runner === null || (await isNewerOrSame(deps, request, read.pc.head, runner.commit))) {
    return pcEdits === "snapshot" ? withPcEdits(deps, request, read.pc) : { kind: "pc", commit: read.pc.head, notes: [] };
  }

  return withNotes(await withRunnerWorktreeEdits(deps, request, runner.commit), [await whyNotPc(deps, request, read.pc, runner.commit)]);
}

async function readPcBranch(deps: Deps, request: BranchSourceRequest): Promise<PcRead> {
  if (request.pcCheckout === null) {
    return { pc: null, note: null };
  }

  const located = await locatePcCheckout(request.pcCheckout, deps.pcCheckouts ?? null);

  if (located.checkout === null) {
    return { pc: null, note: `The PC checkout is not read: ${located.problem}.` };
  }

  if (located.checkout.branch !== request.branch) {
    return { pc: null, note: `The PC checkout ${request.pcCheckout} is on ${located.checkout.branch ?? "no branch"}, not ${request.branch}; it is not read.` };
  }

  return fetchPcHead(deps, request, located.checkout);
}

async function fetchPcHead(deps: Deps, request: BranchSourceRequest, checkout: PcCheckout): Promise<PcRead> {
  try {
    return { pc: { checkout, head: await deps.repoCache.snapshots.fetchPcBranch(request.repo, checkout.commonDir, request.branch) }, note: null };
  } catch (error) {
    return { pc: null, note: `The PC checkout ${checkout.hostPath} is not read: its branch could not be fetched (${(error as Error).message.split("\n")[0]}).` };
  }
}

function isNewerOrSame(deps: Deps, request: BranchSourceRequest, pcHead: string, runnerCommit: string): Promise<boolean> {
  return deps.repoCache.snapshots.isAncestor(request.repo, runnerCommit, pcHead);
}

async function whyNotPc(deps: Deps, request: BranchSourceRequest, pc: PcBranch, runnerCommit: string): Promise<string> {
  const isBehind = await deps.repoCache.snapshots.isAncestor(request.repo, pc.head, runnerCommit);

  return isBehind
    ? `The PC checkout ${pc.checkout.hostPath} is behind PowerLoom's copy of ${request.branch}; PowerLoom's copy is read.`
    : `Warning: the PC checkout ${pc.checkout.hostPath} and PowerLoom's copy of ${request.branch} have diverged (each has commits the other lacks); PowerLoom's copy is read.`;
}

async function withPcEdits(deps: Deps, request: BranchSourceRequest, pc: PcBranch): Promise<BranchSource> {
  const read = `${request.branch} is read from the PC checkout ${pc.checkout.hostPath} (read-only).`;

  try {
    const snapshot = await deps.repoCache.snapshots.ofPcCheckout(request.repo, pc.checkout, pc.head, SNAPSHOT_SCREEN);

    return { kind: "pc", commit: snapshot.sha, notes: [read, ...snapshotNotes(`the PC checkout ${pc.checkout.hostPath}`, snapshot)] };
  } catch (error) {
    return { kind: "pc", commit: pc.head, notes: [read, `Its uncommitted edits could not be read: ${(error as Error).message.split("\n")[0]}`] };
  }
}

function withNotes(source: BranchSource, notes: string[]): BranchSource {
  return { ...source, notes: [...notes, ...source.notes] };
}
