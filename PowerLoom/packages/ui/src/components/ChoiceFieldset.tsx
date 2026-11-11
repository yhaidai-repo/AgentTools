import { chosenAfterClick } from "../lib/choices";
import type { ChoiceGroup } from "../models/ChoiceGroup";

// One question of a confirm window as the toggle chips the repositories use: radio chips for one answer, checkbox chips for many.
// A disabled chip carries its reason as the tooltip.
export function ChoiceFieldset({ group, chosen, onChange }: { group: ChoiceGroup; chosen: string[]; onChange: (values: string[]) => void }) {
  return (
    <fieldset className="confirm-choices">
      <legend>{group.legend}</legend>
      <div className="repo-chips">
        {group.options.map((option) => (
          <label key={option.value} className="repo-check" title={option.title}>
            <input type={group.mode === "one" ? "radio" : "checkbox"} name={group.name} value={option.value} checked={chosen.includes(option.value)} disabled={option.disabled} onChange={() => onChange(chosenAfterClick(group, chosen, option.value))} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
