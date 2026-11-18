/** The Executions page's address for a page and its size; the first page is the default and stays out of it. */
export function executionsUrl(page: number, size: number): string {
  const query = new URLSearchParams();

  if (page > 1) {
    query.set("page", String(page));
  }

  query.set("size", String(size));

  return `/executions?${query.toString()}`;
}
