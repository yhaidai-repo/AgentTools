import type { CleanupSettings } from "@powerloom/core";

// The settings that are keep periods in days.
export type CleanupPeriodField = Exclude<keyof CleanupSettings, "dryRun" | "storageLimitMb">;
