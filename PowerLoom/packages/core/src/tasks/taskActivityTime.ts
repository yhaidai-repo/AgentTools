/** The time a task row shows: an in-progress task's last run activity (its update time without runs), any other task's update time. */
export function activityTimeOf(task: { status: string; updatedAt: Date | string; lastRunAt?: Date | string | null }): Date | string {
  return task.status === "in-progress" ? task.lastRunAt ?? task.updatedAt : task.updatedAt;
}
