// The Runs page's address with its filters: the scope (a flow or an execution), the period, the agent and the outcome,
// the page and the page size. Empty values are left out.
export function runsUrl(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== "").map(([key, value]) => [key, String(value)]));

  return query.size > 0 ? `/runs?${query.toString()}` : "/runs";
}
