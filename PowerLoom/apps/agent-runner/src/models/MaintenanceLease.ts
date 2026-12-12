export type MaintenanceLease = { kind: "none" } | { kind: "held"; owner: string } | { kind: "invalid" };
