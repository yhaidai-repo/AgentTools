import { longTitleProblem } from "./taskTitle";

const REQUIRED_FIELDS = [
  { name: "title", problem: "Give the task a title." },
  { name: "description", problem: "Say what to do." },
];

// The fields the task can't be created with, each with what to tell: an empty one it can't do without, or a title over
// the limit.
export function missingTaskFields(form: FormData): Record<string, string> {
  const empty = REQUIRED_FIELDS.filter((field) => String(form.get(field.name) ?? "").trim() === "");
  const tooLong = longTitleProblem(String(form.get("title") ?? ""));

  return { ...Object.fromEntries(empty.map((field) => [field.name, field.problem])), ...(tooLong && { title: tooLong }) };
}
