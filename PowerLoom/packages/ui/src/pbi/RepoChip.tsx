export function RepoChip({ name, chosen, onToggle }: { name: string; chosen: boolean; onToggle: (name: string) => void }) {
  return <button type="button" className={chosen ? "repo-chip on" : "repo-chip"} aria-pressed={chosen} onClick={() => onToggle(name)}>{name}</button>;
}
