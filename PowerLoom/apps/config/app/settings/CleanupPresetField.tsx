import { CLEANUP_PRESETS } from "@powerloom/ui";
import type { CleanupPeriods, CleanupPreset } from "@powerloom/ui";

interface CleanupPresetFieldProps {
  /** The preset the periods match, or "custom". */
  active: CleanupPreset["id"] | "custom";
  onPick: (periods: CleanupPeriods) => void;
}

// Sets every keep period at once; nothing is saved until Save.
export function CleanupPresetField({ active, onPick }: CleanupPresetFieldProps) {
  return (
    <div className="cleanup-presets" role="group" aria-label="Keep period presets">
      <span className="field-label">Keep periods</span>
      <div className="pill-switch">
        {CLEANUP_PRESETS.map((preset) => (
          <button key={preset.id} type="button" className={preset.id === active ? "on" : undefined} aria-pressed={preset.id === active} onClick={() => onPick(preset.periods)}>{preset.label}</button>
        ))}
      </div>
      {active === "custom" && <span className="field-label">Custom</span>}
    </div>
  );
}
