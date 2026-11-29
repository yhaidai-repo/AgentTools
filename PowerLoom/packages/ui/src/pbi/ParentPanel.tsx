import { Field } from "../components/Field";

export function ParentPanel({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="panel new-pbi-side">
      <Field label="Parent" hint="optional; a PBI at any depth"><input name="parent" inputMode="numeric" placeholder="PBI id, e.g. 102" value={value} onChange={(event) => onChange(event.target.value)} /></Field>
    </div>
  );
}
