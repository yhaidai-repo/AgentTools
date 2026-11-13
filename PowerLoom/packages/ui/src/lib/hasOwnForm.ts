// The form an agent declared, as against the one a human task's steps give (those keep their per-step answer cards).
export function hasOwnForm(data: unknown): boolean {
  return typeof data === "object" && data !== null && "form" in data && (data as { form: unknown }).form !== null;
}
