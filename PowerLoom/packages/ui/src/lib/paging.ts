// The page a list shows: the size and page the address asks for, held to the sizes offered and the pages there are.
export function pagingOf(total: number, requested: { page?: string; size?: string }, sizes: number[]): { page: number; size: number; pages: number } {
  const size = sizes.includes(Number(requested.size)) ? Number(requested.size) : sizes[0];
  const pages = Math.max(Math.ceil(total / size), 1);

  return { page: Math.min(Math.max(Number(requested.page) || 1, 1), pages), size, pages };
}
