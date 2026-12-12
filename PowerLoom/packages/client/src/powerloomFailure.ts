type ProblemDetails = { title?: string; detail?: string; errors?: Record<string, string[]> };

// An expected refusal comes back as ProblemDetails; its detail is the message, else its title, else its validation errors, else the status.
export function problemDetail(error: unknown, response: Response): string {
  const problem = (error ?? {}) as ProblemDetails;

  return nonBlank(problem.detail) ?? nonBlank(problem.title) ?? validationText(problem.errors) ?? `PowerLoom answered ${response.status} without a message.`;
}

export function powerloomFailure(error: unknown, response: Response): { ok: false; error: string } {
  return { ok: false, error: problemDetail(error, response) };
}

function nonBlank(text: unknown): string | null {
  return typeof text === "string" && text.trim().length > 0 ? text : null;
}

function validationText(errors: ProblemDetails["errors"]): string | null {
  const lines = Object.entries(errors ?? {}).flatMap(([field, messages]) => (Array.isArray(messages) ? messages : []).filter((message) => nonBlank(message) !== null).map((message) => `${field}: ${message}`));

  return lines.length === 0 ? null : lines.join("; ");
}
