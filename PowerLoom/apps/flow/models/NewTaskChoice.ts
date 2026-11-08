// What New task offers for the flow the address names: a flow's first agent's type (Create runs the flow), every type
// without a flow, or nothing for a flow the vault does not have (or one without agents).
export type NewTaskChoice = { kind: "flow"; flowId: string; type: string } | { kind: "none" } | { kind: "missing" };
