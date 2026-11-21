import type { ModelPicker } from "@powerloom/core";
import { Field } from "../components/Field";

// A task's model: the agent's own unless one is chosen (an empty value posts no model). Posted as `model`.
export function ModelPanel({ picker, type, value }: { picker: ModelPicker; type: string; value: string }) {
  return (
    <div className="panel new-pbi-side">
      <Field label="Model">
        <select key={value} name="model" defaultValue={value}>
          <option value="">{picker.defaultLabels[type] ?? picker.fallbackLabel}</option>
          {picker.groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>
    </div>
  );
}
