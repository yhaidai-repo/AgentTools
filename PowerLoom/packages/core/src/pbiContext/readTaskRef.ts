import { localItem, type PowerLoomDb } from "@powerloom/db";
import { eq, sql } from "drizzle-orm";
import { formOf } from "../answerForms/formOf";
import { answersViewOf } from "../answerForms/itemForms";
import { attachmentRef } from "../attachmentIds";
import { latestBuildOf } from "../implementation/latestBuild";
import type { ParsedRef } from "../models/ParsedRef";
import type { SnapshotOwner } from "../models/SnapshotOwner";
import type { TaskRefRow } from "../models/TaskRefRow";
import { latestPlanOf } from "../planning/latestPlan";
import { workOwnerOf } from "../work/workOwner";
import { ownerRef, pbiRef, resultRefOf, taskRef } from "./refNames";
import { refJson } from "./refJson";
import { buildView, planView } from "./snapshotViews";

// The outer item is named in full: a single-table select leaves its columns unqualified, which a subquery would read as its own.
const TASK_COLUMNS = {
  id: localItem.id,
  kind: localItem.kind,
  status: localItem.status,
  priority: localItem.priority,
  title: localItem.title,
  pbiId: localItem.pbiId,
  parentId: localItem.parentId,
  body: localItem.body,
  resolution: localItem.resolution,
  data: localItem.data,
  createdAt: localItem.createdAt,
  closedAt: localItem.closedAt,
  attachments: sql<TaskRefRow["attachments"]>`coalesce((select json_agg(json_build_object('id', att.id, 'fileName', att.file_name) order by att.id) from attachment att where att.item_id = local_item.id), '[]'::json)`,
  results: sql<TaskRefRow["results"]>`coalesce((select json_agg(json_build_object('id', res.id, 'runId', res.run_id) order by res.created_at, res.id) from run_result res where res.task_id = local_item.id), '[]'::json)`,
};

// TASK-<id> (or the bare item id): the item; TASK-<id>:plan|build: the latest plan or build of the task's work.
export function readTaskRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  return ref.version ? readTaskVersion(db, ref.id, ref.version) : readTask(db, ref.id);
}

async function readTask(db: PowerLoomDb, id: string): Promise<string | null> {
  const [task] = await db.select(TASK_COLUMNS).from(localItem).where(eq(localItem.id, id));

  return task ? refJson(taskView(task)) : null;
}

export function taskView(task: TaskRefRow): object {
  return {
    ref: taskRef(task.id),
    action: task.kind,
    status: task.status,
    priority: task.priority,
    title: task.title,
    pbi: task.pbiId === null ? null : pbiRef(task.pbiId),
    parent: task.parentId === null ? null : taskRef(task.parentId),
    body: task.body,
    resolution: task.resolution,
    form: formOf(task.data),
    answer: answersViewOf(task.data),
    data: task.data,
    createdAt: task.createdAt,
    closedAt: task.closedAt,
    attachments: task.attachments.map((file) => `${attachmentRef(file.id)} ${file.fileName}`),
    results: task.results.map(resultRefOf),
  };
}

// A task of a PBI works on the PBI, any other on its root task: the version read is that owner's, and says whose it is.
async function readTaskVersion(db: PowerLoomDb, id: string, version: string): Promise<string | null> {
  const [task] = await db.select().from(localItem).where(eq(localItem.id, id));

  if (!task) {
    return null;
  }

  const owner = await workOwnerOf(db, task);
  const view = await VERSION_READERS[version](db, owner);

  return view ? refJson({ owner: ownerRef(owner), ...view }) : null;
}

const VERSION_READERS: Record<string, (db: PowerLoomDb, owner: SnapshotOwner) => Promise<object | null>> = {
  plan: latestPlanViewOf,
  build: latestBuildViewOf,
};

async function latestPlanViewOf(db: PowerLoomDb, owner: SnapshotOwner): Promise<object | null> {
  const latest = await latestPlanOf(db, owner);

  return latest ? planView(latest) : null;
}

async function latestBuildViewOf(db: PowerLoomDb, owner: SnapshotOwner): Promise<object | null> {
  const latest = await latestBuildOf(db, owner);

  return latest ? buildView(latest) : null;
}
