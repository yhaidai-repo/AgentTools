import type { DirectWriteCount } from "./DirectWriteCount";

// A file allowed to keep its direct writes, and why (which stage removes them, or that they are telemetry).
export interface DirectWriteAllowance extends DirectWriteCount {
  reason: string;
}
