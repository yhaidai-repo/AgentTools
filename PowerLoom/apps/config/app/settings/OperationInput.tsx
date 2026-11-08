import type { OperationField } from "@/models/OperationField";

// The input of one global operational setting. Empty means the .env default applies, which the placeholder shows.
export function OperationInput({ field }: { field: OperationField }) {
  return <input name={field.name} type={field.kind} min={field.min} max={field.max} defaultValue={field.value ?? ""} placeholder={placeholderOf(field)} />;
}

function placeholderOf(field: OperationField): string {
  if (field.placeholder !== undefined) {
    return field.placeholder;
  }

  return field.fallback === null ? "" : `${field.fallback} (default)`;
}
