import { Suspense, use } from "react";
import { CLEANUP_AREAS, DonutChart, areaSizeOf, formatBytes } from "@powerloom/ui";
import type { CleanupPeriodField, CleanupPeriods, LogRetentionDays, LogRetentionField } from "@powerloom/ui";
import type { StorageUsage } from "@/lib/cleanupUsage";
import { CleanupAreaRow } from "./CleanupAreaRow";

interface CleanupAreaRowsProps {
  usage: Promise<StorageUsage | null>;
  periods: CleanupPeriods;
  savedPeriods: CleanupPeriods;
  onChange: (field: CleanupPeriodField, days: number) => void;
  logDays: LogRetentionDays;
  savedLogDays: LogRetentionDays;
  onLogChange: (field: LogRetentionField, days: number) => void;
}

type AreaListProps = Omit<CleanupAreaRowsProps, "usage"> & {
  measured: StorageUsage | null;
  /** Stands where a size would, while there is none. */
  unmeasured: string;
};

// The donut of what each area holds beside a row per area. The fallback lists the same rows without sizes: the keep
// periods must be in the form while measuring, or a Save then would post none of them.
export function CleanupAreaRows({ usage, ...props }: CleanupAreaRowsProps) {
  return (
    <Suspense fallback={<AreaList {...props} measured={null} unmeasured="Measuring…" />}>
      <MeasuredAreaList usage={usage} {...props} />
    </Suspense>
  );
}

function MeasuredAreaList({ usage, ...props }: CleanupAreaRowsProps) {
  return <AreaList {...props} measured={use(usage)} unmeasured="Size unknown" />;
}

function AreaList({ measured, unmeasured, ...periodProps }: AreaListProps) {
  const slices = CLEANUP_AREAS.map((area) => ({ key: area.id, label: area.label, color: area.color, value: areaSizeOf(area, measured?.areas ?? [])?.bytes ?? 0 }));

  return (
    <div className="cleanup-areas">
      <DonutChart label="Storage by cleanup area" slices={slices} format={formatBytes} empty={measured ? "Nothing stored" : unmeasured} />
      <ul>
        {CLEANUP_AREAS.map((area) => (
          <CleanupAreaRow key={area.id} area={area} measured={measured} unmeasured={unmeasured} {...periodProps} />
        ))}
      </ul>
    </div>
  );
}
