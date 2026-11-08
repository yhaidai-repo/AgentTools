import { z } from "zod";
import type { Outcome } from "../models/Outcome";
import { guideRequestBlock, guideRequestFields, guideRequestProblem, guideRequestSchema } from "./request";

export const DEMONSTRATION_TASK_TYPE = "demonstration";
const REQUEST_BLOCK = /\x60{3}demonstration\s*\n[\s\S]*?\n\x60{3}/g;
const fields = guideRequestFields.shape;

// What the Tasks page's demonstration form asks for, taken the same way by task_create and schedule_save: it becomes the
// task's demonstration input block. Without that block the agent gets no app or browser tools, so the task can't run.
export const demonstrationInput = guideRequestFields.extend({
  mode: fields.mode.describe("local-stack: the branch's services started on the local DevHub stack; remote-url: an app already running at url"),
  url: fields.url.describe("The entry URL the guide starts at (http or https, no credentials, query or fragment)"),
  allowedOrigins: fields.allowedOrigins.optional().describe("Origins the browser may open, sign-in included; the entry URL's origin when left out"),
  branch: fields.branch.describe("local-stack: the branch to run"),
  services: fields.services.describe("local-stack: the DevHub services to start (list_services)"),
  audience: fields.audience.describe("Who reads the guide"),
  environment: fields.environment.describe("The environment the guide shows"),
  permittedActions: fields.permittedActions.describe("What the agent may do in the app"),
  data: fields.data.describe("The data it may use"),
  owner: fields.owner.describe("Who owns the guide"),
  release: fields.release.describe("The release the guide is for"),
  build: fields.build.describe("The build as you state it (commit, version), for a remote app that shows none"),
  maskSelectors: fields.maskSelectors.describe("CSS selectors masked in every screenshot; password inputs always are"),
  sensitiveTypes: fields.sensitiveTypes.describe("Sensitive data types to hide in this task's screenshots and GIFs (server-names, hostnames, real-names, secrets, addresses, phi); added to the PowerLoom-wide and the vault's types, they can't remove any"),
  startCookies: fields.startCookies.describe("Cookies set on the entry origin before the first frame, to select seeded demo data; plain names and values, never a session or a secret"),
  destination: fields.destination.describe("Where the guide is published; unspecified leaves it to a later hand-off"),
});
export type DemonstrationInput = z.infer<typeof demonstrationInput>;

const MISSING_INPUT = "A demonstration task needs its inputs: pass demonstration (environment, entry URL, audience, permitted actions, data, owner) and put the flows to show in the description.";

// The description a new task (or a schedule's tasks) of the type is saved with: given inputs replace any input block in
// it; without them, the description must already carry a valid one. Other types keep their description as it is.
export function demonstrationTaskDescription(type: string, description: string, input: DemonstrationInput | null): Outcome<string> {
  if (type !== DEMONSTRATION_TASK_TYPE) {
    return { ok: true, value: description };
  }

  if (input) {
    return withRequestBlock(description, input);
  }

  const problem = guideRequestProblem(description);

  return problem === null ? { ok: true, value: description } : { ok: false, error: `${MISSING_INPUT} (${problem})` };
}

function withRequestBlock(description: string, input: DemonstrationInput): Outcome<string> {
  const parsed = guideRequestSchema.safeParse({ ...input, allowedOrigins: input.allowedOrigins ?? entryOrigin(input.url) });

  if (!parsed.success) {
    return { ok: false, error: "Invalid demonstration input: " + z.prettifyError(parsed.error) };
  }

  return { ok: true, value: description.replace(REQUEST_BLOCK, "").trim() + guideRequestBlock(parsed.data) };
}

// An unusable URL gets no default origin; the schema then names the URL itself.
function entryOrigin(url: string): string[] {
  try {
    return [new URL(url).origin];
  } catch {
    return [];
  }
}
