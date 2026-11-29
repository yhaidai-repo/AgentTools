import type { MarkdownFieldProps } from "../models/MarkdownFieldProps";

export function MarkdownField({ label, name, rows, value, onChange, placeholder }: MarkdownFieldProps) {
  return (
    <label className="field">
      <span>{label} <small>Markdown</small></span>
      <textarea name={name} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}
