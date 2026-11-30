import { field } from "./formFields";

const REQUIRED_FIELDS = [
  ["orgUrl", "Organization URL"],
  ["project", "Project"],
  ["team", "Team"],
  ["user", "Assigned to"],
] as const;

const PAT_LABEL = "Personal access token";

// The fields are needed only while the integration is switched on: an off card may be saved empty. The token is needed
// too, unless one is already saved (the form says so in `hasPat`; PowerLoom checks it again).
export function missingAdoFields(form: FormData): string[] {
  const missing = REQUIRED_FIELDS.filter(([name]) => field(form, name).length === 0).map(([, label]) => label);

  return isPatMissing(form) ? [...missing, PAT_LABEL] : missing;
}

function isPatMissing(form: FormData): boolean {
  return field(form, "pat").length === 0 && field(form, "hasPat") !== "true";
}
