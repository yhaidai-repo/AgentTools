import { field } from "./formFields";

const REQUIRED_FIELDS = [
  ["orgUrl", "Organization URL"],
  ["project", "Project"],
  ["team", "Team"],
  ["user", "Assigned to"],
] as const;

// The fields are needed only while the integration is switched on: an off card may be saved empty.
export function missingAdoFields(form: FormData): string[] {
  return REQUIRED_FIELDS.filter(([name]) => field(form, name).length === 0).map(([, label]) => label);
}
