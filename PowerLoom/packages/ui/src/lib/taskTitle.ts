// What task creation refuses beyond (PowerLoom's TaskCreation.TitleMax, on the trimmed title).
export const TASK_TITLE_MAX = 120;

// A title typed elsewhere (New PBI takes 255) may arrive longer than the task's own input lets one type.
export function longTitleProblem(title: string): string | undefined {
  const length = title.trim().length;

  return length > TASK_TITLE_MAX ? `A task's title takes at most ${TASK_TITLE_MAX} characters; this one has ${length}.` : undefined;
}
