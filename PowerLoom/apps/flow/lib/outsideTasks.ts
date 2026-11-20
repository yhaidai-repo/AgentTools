import { activityTimeOf } from "@powerloom/core/src/tasks/taskActivityTime";
import { taskBucket } from "@powerloom/core/src/tasks/taskLooks";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import type { TaskOutsideFlowRow } from "@/models/TaskOutsideFlowRow";

export function taskOutsideFlowOf(row: TaskOutsideFlowRow): TaskOutsideFlow {
  return { id: row.id, kind: row.kind, title: row.title, status: row.status, bucket: taskBucket(row), updatedAt: new Date(activityTimeOf(row)).toISOString() };
}
