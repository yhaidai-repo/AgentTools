import { AttachmentRow, type AttachmentEntry } from "@powerloom/ui";
import { managementHref, taskUrl } from "@/lib/webUrl";

// The files on the PBI. They download from the web app, which serves them.
export function PbiAttachments({ adoId, attachments }: { adoId: number; attachments: readonly AttachmentEntry[] }) {
  if (attachments.length === 0) {
    return <p className="empty">None.</p>;
  }

  return (
    <div className="item-rows">
      {attachments.map((entry) => <AttachmentRow key={entry.id} entry={entry} href={managementHref(`/pbis/${adoId}/attachments/${entry.id}`)} itemHref={entry.itemId ? taskUrl(entry.itemId) : null} sourceNote={null} />)}
    </div>
  );
}
