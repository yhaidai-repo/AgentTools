// No zod here: the task page's select imports this in the browser.
export const HIGHEST_PRIORITY = 1;
export const LOWEST_PRIORITY = 5;

export const TASK_PRIORITIES: readonly number[] = Array.from({ length: LOWEST_PRIORITY - HIGHEST_PRIORITY + 1 }, (_, index) => HIGHEST_PRIORITY + index);
