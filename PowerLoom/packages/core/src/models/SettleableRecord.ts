import type { MaintenanceRecord } from "@powerloom/vault";

// The part of a register record the review's "settled" lookup compares: where it is, its id and its own Updated date.
export type SettleableRecord = Pick<MaintenanceRecord, "path" | "id" | "updated">;
