import { areaSizeOf, formatBytes, keepChoices, shareText } from "@powerloom/ui";
import type { CleanupArea, CleanupAreaSize, CleanupPeriodField, CleanupPeriods } from "@powerloom/ui";
import type { StorageUsage } from "@/lib/cleanupUsage";

interface CleanupAreaRowProps {
  area: CleanupArea;
  measured: StorageUsage | null;
  /** Stands where the size would, while there is none. */
  unmeasured: string;
  periods: CleanupPeriods;
  savedPeriods: CleanupPeriods;
  onChange: (field: CleanupPeriodField, days: number) => void;
}

// One area: its colour in the donut, what it holds (or why that is unknown) and how long its items are kept.
export function CleanupAreaRow({ area, measured, unmeasured, periods, savedPeriods, onChange }: CleanupAreaRowProps) {
  const size = measured ? areaSizeOf(area, measured.areas) : null;

  return (
    <li className="cleanup-area">
      <div className="cleanup-area-head">
        <span className="cleanup-swatch" style={{ background: area.color }} aria-hidden="true" />
        <span className="cleanup-area-label">{area.label}</span>
        {!size && <span className="cleanup-area-note">{unmeasured}</span>}
        {size && hasKnownSize(size) && <span className="cleanup-area-size">{formatBytes(size.bytes)}</span>}
        {size && hasKnownSize(size) && <span className="cleanup-area-share">{shareText(size.bytes, measured?.bytes ?? 0)}</span>}
      </div>
      {size?.notes.map((note) => <p key={note} className="cleanup-area-note">{note}</p>)}
      <div className="cleanup-periods">
        {area.periods.map((period) => (
          <label key={period.field} className="cleanup-period">
            <span>{period.sentence}</span>
            <select name={period.field} value={periods[period.field]} onChange={(event) => onChange(period.field, Number(event.target.value))}>
              {keepChoices(period, periods, savedPeriods[period.field]).map((choice) => (
                <option key={choice.value} value={choice.value}>{choice.label}</option>
              ))}
            </select>
          </label>
        ))}
        {area.keptAs && <span className="cleanup-period">{area.keptAs}</span>}
      </div>
    </li>
  );
}

// Nothing measured but a reason why: the reason stands for the size, since "0 B" would read as empty.
function hasKnownSize(size: CleanupAreaSize): boolean {
  return size.bytes > 0 || size.notes.length === 0;
}
