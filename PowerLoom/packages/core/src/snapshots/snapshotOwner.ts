import { implementationSnapshot, planningSnapshot } from "@powerloom/db";
import { eq, type SQL } from "drizzle-orm";
import type { SnapshotOwner } from "../models/SnapshotOwner";

export function pbiOwner(pbiId: number): SnapshotOwner {
  return { pbiId, taskId: null };
}

export function taskOwner(taskId: string): SnapshotOwner {
  return { pbiId: null, taskId };
}

export function planningOf(owner: SnapshotOwner): SQL {
  return owner.pbiId === null ? eq(planningSnapshot.taskId, owner.taskId!) : eq(planningSnapshot.pbiId, owner.pbiId);
}

export function implementationOf(owner: SnapshotOwner): SQL {
  return owner.pbiId === null ? eq(implementationSnapshot.taskId, owner.taskId!) : eq(implementationSnapshot.pbiId, owner.pbiId);
}
