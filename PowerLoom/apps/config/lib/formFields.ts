// The fields of a settings form, as the actions read them.

// Every feature section's switch (user decision 2026-10-06).
export function isEnabled(form: FormData): boolean {
  return form.get("enabled") === "on";
}

export function field(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}
