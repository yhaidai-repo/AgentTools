export const PORT_TAKEN = /port is already allocated|address already in use|ports are not available|only one usage of each socket address/i;

export function statusOf(error: unknown): number | undefined {
  return (error as { statusCode?: number } | null)?.statusCode;
}

export function isNotFound(error: unknown): boolean {
  return statusOf(error) === 404;
}

export function isConflict(error: unknown): boolean {
  return statusOf(error) === 409;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
