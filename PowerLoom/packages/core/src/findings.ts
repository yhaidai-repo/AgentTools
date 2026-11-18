import type { RegisterJob } from "./models/RegisterJob";
import type { SubmitFindingRequest } from "./models/SubmitFindingRequest";

const REGISTER_KINDS: Record<SubmitFindingRequest["type"], RegisterJob["kind"]> = { question: "questions", issue: "issues" };

// The register job of a submitted finding: what the worker adds to the project's register once PowerLoom saved the user's version.
export function registerJobOf(request: SubmitFindingRequest): RegisterJob {
  return {
    findingId: request.itemId,
    project: request.project,
    kind: REGISTER_KINDS[request.type],
    title: request.title ?? "",
    text: request.text ?? "",
    default: request.default,
    options: request.options,
  };
}
