import { attachmentRef } from "@powerloom/core/src/attachmentIds";
import type { AdoSettings } from "@powerloom/core/src/models/AdoSettings";
import type { PbiDetail } from "@powerloom/core/src/pbiPage/pbiDetail";
import { documentUrl, linkedDocumentKind, pbiLinkedUrls } from "@powerloom/core/src/urls";
import { ExternalLink } from "../../components/ExternalLink";
import { MarkdownBlock } from "../../components/MarkdownBlock";
import { Panel } from "../../components/Panel";
import { shortUrl } from "../../lib/shortUrl";
import type { PbiPageActions } from "../../models/PbiPageActions";
import type { PbiPageHrefs } from "../../models/PbiPageHrefs";
import { AttachmentRow } from "../AttachmentRow";
import { AttachmentForm } from "./AttachmentForm";
import { ChildItems } from "./ChildItems";
import { ConfluenceLinkForm } from "./ConfluenceLinkForm";
import { LoadFromConfluenceButton } from "./LoadFromConfluenceButton";
import { RemoveLinkButton } from "./RemoveLinkButton";

const LINK_ADDED_BY: Record<string, string> = { user: "you", refinement: "refinement", research: "research", design: "design" };

interface AdoTabProps {
  detail: PbiDetail;
  /** The vault's active Azure DevOps integration; null without it. */
  ado: AdoSettings | null;
  hrefs: PbiPageHrefs;
  actions: PbiPageActions;
  /** The upload field's accept attribute. */
  accept: string;
}

// The PBI as Azure DevOps has it, with what the agents read on top: its Azure DevOps child items, linked documents,
// attachments. Children created in PowerLoom (reported bugs) are on the Agents tab. `ado` is the vault's active
// integration: without it the tab is the PBI's own details and says nothing of Azure DevOps.
export function AdoTab({ detail, ado, hrefs, actions, accept }: AdoTabProps) {
  const { pbi } = detail;
  const adoChildren = detail.children.filter((child) => child.source === "ado");
  const emptyText = ado ? "Empty in Azure DevOps." : "Empty.";

  return (
    <div className="pbi-page-panels">
      <Panel title="Description"><TextBlock text={pbi.descriptionMd} emptyText={emptyText} /></Panel>
      <Panel title="Acceptance criteria"><TextBlock text={pbi.acceptanceCriteriaMd} emptyText={emptyText} /></Panel>
      {ado && pbi.extraFieldsMd && <Panel title="More from Azure DevOps"><MarkdownBlock text={pbi.extraFieldsMd} /></Panel>}
      <Panel title="Child items" table={adoChildren.length > 0}><ChildItems items={adoChildren} ado={ado} hrefOf={hrefs.task.pbi} /></Panel>
      <Panel title="Linked documents"><LinkedDocuments detail={detail} loadFromConfluence={actions.loadFromConfluence} /></Panel>
      <Panel title="Attachments"><Attachments detail={detail} hrefs={hrefs} actions={actions} accept={accept} /></Panel>
    </div>
  );
}

// Description and acceptance criteria are markdown (sync converts ADO's HTML).
function TextBlock({ text, emptyText }: { text: string | null; emptyText: string }) {
  return text ? <MarkdownBlock text={text} /> : <p className="empty">{emptyText}</p>;
}

function LinkedDocuments({ detail, loadFromConfluence }: { detail: PbiDetail; loadFromConfluence: PbiPageActions["loadFromConfluence"] }) {
  const urls = pbiLinkedUrls(detail.pbi);

  if (urls.length === 0) {
    return <p className="empty">None in the description or acceptance criteria.</p>;
  }

  return (
    <div className="item-rows">
      {urls.map((url) => <LinkedDocument key={url} adoId={detail.pbi.adoId} url={url} provided={providedBy(detail, url)} loadFromConfluence={loadFromConfluence} />)}
    </div>
  );
}

interface LinkedDocumentProps {
  adoId: number;
  url: string;
  provided: string[];
  loadFromConfluence: PbiPageActions["loadFromConfluence"];
}

// A missing Confluence page can be loaded right here (the worker fetches it); other documents are uploaded below. A web
// page without content is read by agents with web access, who save their notes on it (user decision 2026-10-14).
function LinkedDocument({ adoId, url, provided, loadFromConfluence }: LinkedDocumentProps) {
  const link = <ExternalLink href={url} className="item-title" title={url}>{shortUrl(url)} ↗</ExternalLink>;

  if (provided.length > 0) {
    return <div className="item-row"><span className="dot ok" />{link}<span className="item-state">content provided ({provided.join(", ")})</span></div>;
  }

  if (linkedDocumentKind(url) === "web") {
    return <div className="item-row"><span className="dot" />{link}<span className="item-state">read by agents with web access</span></div>;
  }

  return (
    <div className="item-row">
      <span className="dot warn" />{link}<span className="item-state text-warn">content missing for agents</span>
      {linkedDocumentKind(url) === "confluence" && <LoadFromConfluenceButton adoId={adoId} url={url} action={loadFromConfluence} />}
    </div>
  );
}

function Attachments({ detail, hrefs, actions, accept }: { detail: PbiDetail; hrefs: PbiPageHrefs; actions: PbiPageActions; accept: string }) {
  return (
    <>
      {detail.attachments.length + detail.pbi.confluencePages.length === 0 ? <p className="empty">None.</p> : <AttachmentRows detail={detail} hrefs={hrefs} removeLink={actions.removeConfluenceLink} />}
      <div className="attachment-forms">
        <AttachmentForm adoId={detail.pbi.adoId} accept={accept} action={actions.addAttachment} />
        <ConfluenceLinkForm adoId={detail.pbi.adoId} action={actions.addConfluenceLink} />
      </div>
      <p className="hint">PDF, Word (.docx), Excel (.xlsx), CSV, HTML (e.g. a saved Confluence page), Markdown or text are converted to text for the agents; images are stored only. Max 20 MB per file; several files at once, also pasted (Ctrl+V) or dropped.</p>
    </>
  );
}

// A compact list (user decision 2026-10-18): the file, where it came from and what it is the content of on a quiet
// line under it, its size, what the agents read, and when it came.
function AttachmentRows({ detail, hrefs, removeLink }: { detail: PbiDetail; hrefs: PbiPageHrefs; removeLink: PbiPageActions["removeConfluenceLink"] }) {
  const { adoId } = detail.pbi;

  return (
    <div className="item-rows">
      {detail.attachments.map((entry) => (
        <AttachmentRow
          key={entry.id}
          entry={entry}
          href={hrefs.attachment(adoId, entry.id)}
          itemHref={entry.itemId ? hrefs.task.task({ id: entry.itemId, pbiId: adoId }) : null}
          sourceNote={entry.sourceUrl && <> · content of <span title={entry.sourceUrl}>{shortUrl(entry.sourceUrl)}</span></>}
        />
      ))}
      {detail.pbi.confluencePages.map((page) => (
        <div key={page.url} className="item-row file-row">
          <span className="id">link</span>
          <span className="item-title">
            <ExternalLink href={page.url}>{page.title} ↗</ExternalLink>
            <span className="file-meta">Confluence link, added by {LINK_ADDED_BY[page.by] ?? page.by}{page.why ? ` · ${page.why}` : ""}</span>
          </span>
          <span className="item-state">read with the Confluence tools</span>
          <RemoveLinkButton adoId={adoId} url={page.url} action={removeLink} />
        </div>
      ))}
    </div>
  );
}

function providedBy(detail: PbiDetail, url: string): string[] {
  return detail.attachments.filter((entry) => entry.sourceUrl !== null && documentUrl(entry.sourceUrl) === url).map((entry) => attachmentRef(entry.id));
}
