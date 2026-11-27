const MODES = [
  { value: "on", label: "Report only", hint: "list what would go, delete nothing" },
  { value: "off", label: "Delete", hint: "remove what is past its keep period" },
];

// Posted as `dryRun`: "on" for Report only, "off" for Delete.
export function CleanupModeField({ dryRun }: { dryRun: boolean }) {
  return (
    <fieldset className="cleanup-mode">
      <legend className="field-label">What a cleanup does</legend>
      {MODES.map((mode) => (
        <label key={mode.value}>
          <input type="radio" name="dryRun" value={mode.value} defaultChecked={(mode.value === "on") === dryRun} />
          <span>{mode.label}<small>{mode.hint}</small></span>
        </label>
      ))}
    </fieldset>
  );
}
