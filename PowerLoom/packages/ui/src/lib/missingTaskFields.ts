const REQUIRED_FIELDS = [
  { name: "title", problem: "Give the task a title." },
  { name: "description", problem: "Say what to do." },
  { name: "acceptanceCriteria", problem: "Say when it is done." },
];

// The fields the task can't do without, each with what to tell when it is empty.
export function missingTaskFields(form: FormData): Record<string, string> {
  const empty = REQUIRED_FIELDS.filter((field) => String(form.get(field.name) ?? "").trim() === "");

  return Object.fromEntries(empty.map((field) => [field.name, field.problem]));
}
