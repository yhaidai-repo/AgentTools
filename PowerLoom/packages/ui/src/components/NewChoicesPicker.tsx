import type { InstallChoice } from "@powerloom/core";

interface NewChoicesPickerProps {
  choices: InstallChoice[];
  selected: string[];
  onToggle: (name: string) => void;
}

// What the release adds that this install was never asked about: one box each, beside Update: ticked for an app the install already has, unticked for one it lacks. Shown only when the
// release has such choices, so an update with none looks as it always did.
export function NewChoicesPicker({ choices, selected, onToggle }: NewChoicesPickerProps) {
  if (choices.length === 0) {
    return null;
  }

  return (
    <fieldset className="update-choices">
      <legend>New in this release: choose what to install</legend>
      {choices.map((choice) => (
        <label key={choice.name} className="update-choice">
          <input type="checkbox" checked={selected.includes(choice.name)} onChange={() => onToggle(choice.name)} />
          <span>{choice.title}</span>
        </label>
      ))}
    </fieldset>
  );
}
