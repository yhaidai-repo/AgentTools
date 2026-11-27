import { z } from "zod";
import { HIGHEST_PRIORITY, LOWEST_PRIORITY } from "../tasks/taskPriorities";

// A task's own priority; the API holds the same range.
export const taskPriority = z.number().int().min(HIGHEST_PRIORITY).max(LOWEST_PRIORITY);
