import type { CleanupPeriodField } from "./CleanupPeriodField";

// Days per keep period; 0 = never delete.
export type CleanupPeriods = Record<CleanupPeriodField, number>;
