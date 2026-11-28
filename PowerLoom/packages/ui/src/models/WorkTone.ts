// How a work item's status reads, the same for every kind of item: not started, waiting for an agent, an agent at work,
// the person's turn, finished well, failed, or set aside.
export type WorkTone = "neutral" | "active" | "running" | "attention" | "good" | "bad" | "off";
