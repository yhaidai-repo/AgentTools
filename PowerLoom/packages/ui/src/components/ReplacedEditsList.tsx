import type { ReplacedEdit } from "@powerloom/core";

interface ReplacedEditsListProps {
  edits: ReplacedEdit[];
  /** The Management app's address when the page is in another app; empty in Management itself. */
  managementUrl: string;
}

// What a deploy replaced of the user's own edits, each with where its old version is kept.
export function ReplacedEditsList({ edits, managementUrl }: ReplacedEditsListProps) {
  return (
    <>
      <p>Replaced your edit of:</p>
      <ul className="update-notes">
        {edits.map((edit) => (
          <li key={edit.label}>
            <a href={`${managementUrl}${edit.href}`}>{edit.label}</a> ({edit.kept})
          </li>
        ))}
      </ul>
    </>
  );
}
