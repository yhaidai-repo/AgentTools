/** What a connection means: the order of a fixed flow's agents, a call the entry of an orchestrated flow may make, or nothing (an orchestrated flow's connection that doesn't leave its entry). */
export type EdgeRole = "order" | "call" | "idle";
