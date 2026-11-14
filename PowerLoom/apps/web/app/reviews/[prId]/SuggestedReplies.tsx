import { CopyButton } from "@powerloom/ui";
import { Panel } from "@/components/Panel";
import { adoThreadUrl } from "@/lib/threadLink";
import type { ReviewerNoteDetails } from "@/models/ReviewerNoteDetails";

// What Better Review suggests you answer another reviewer's thread, for the threads it disagrees with or settled as not
// fixing (user decision 2026-11-14): copy it and post it yourself; PowerLoom posts nothing to Azure DevOps. The page shows no
// reviewer threads of its own, so each reply says whose thread it is, where, and how the review weighed it.
export function SuggestedReplies({ notes, prUrl }: { notes: ReviewerNoteDetails[]; prUrl: string }) {
  const replies = notes.filter((note) => note.suggestedReply);

  if (replies.length === 0) {
    return null;
  }

  return (
    <Panel title="Suggested replies" aside={<small>{replies.length}</small>}>
      {replies.map((note) => <SuggestedReply key={note.threadId} note={note} prUrl={prUrl} />)}
    </Panel>
  );
}

function SuggestedReply({ note, prUrl }: { note: ReviewerNoteDetails; prUrl: string }) {
  const link = adoThreadUrl(prUrl, note.threadId);
  const where = [note.author, placeOf(note)].filter(Boolean).join(" · ");

  return (
    <div className="say agent suggested-reply">
      <b>Thread {note.threadId} · {note.verdict.replace("_", " ")}</b>
      {(where || link) && <small>{where}{link && <>{where && " · "}<a href={link} target="_blank" rel="noreferrer">open in Azure DevOps</a></>}</small>}
      <small>{note.note}</small>
      <div className="reply-text">{note.suggestedReply}</div>
      <div className="actions"><CopyButton text={note.suggestedReply!} /></div>
    </div>
  );
}

function placeOf(note: ReviewerNoteDetails): string | null {
  if (!note.filePath) {
    return null;
  }

  return note.line ? `${note.filePath.replace(/^\//, "")} L${note.line}` : note.filePath.replace(/^\//, "");
}
