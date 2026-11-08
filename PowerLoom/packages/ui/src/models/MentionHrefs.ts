import type { TaskHrefs } from "./TaskHrefs";

// What a PBI mention in agent-written text needs to link: the PBI's page and its latest result of a kind.
export type MentionHrefs = Pick<TaskHrefs, "pbi" | "pbiResult">;
