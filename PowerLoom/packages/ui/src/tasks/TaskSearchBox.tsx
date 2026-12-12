interface TaskSearchBoxProps {
  search: string;
  /** The address parts the search keeps (the filters and the scope); an empty one is left out. */
  hidden: Record<string, string>;
}

// The Tasks page's search box: title and id, applied on Enter; the filters and the scope it is given stay.
export function TaskSearchBox({ search, hidden }: TaskSearchBoxProps) {
  return (
    <form method="get" action="/tasks" className="task-search" role="search">
      {Object.entries(hidden).filter(([, value]) => value !== "").map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <input type="search" name="q" defaultValue={search} placeholder="Search title or id" aria-label="Search tasks by title or id" size={22} />
    </form>
  );
}
