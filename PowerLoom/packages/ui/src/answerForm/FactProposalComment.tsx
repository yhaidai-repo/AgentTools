// The optional comment of a fact proposal's answer, collapsed under the buttons; it posts as the answer's `resolution`.
export function FactProposalComment() {
  return (
    <details className="fact-comment">
      <summary>Add a comment (optional)</summary>
      <textarea name="resolution" rows={2} aria-label="Comment" placeholder="Comment (optional)" />
    </details>
  );
}
