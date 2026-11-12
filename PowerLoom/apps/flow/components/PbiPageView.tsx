import { Breadcrumbs, ChildItemRows, ItemList, MarkdownBlock, Panel, type Crumb } from "@powerloom/ui";
import type { PbiPage } from "@/models/PbiPage";
import { executionUrl, pbiUrl, taskUrl } from "@/lib/webUrl";
import { PbiAttachments } from "./PbiAttachments";
import { PbiExecutions } from "./PbiExecutions";
import { PbiHero } from "./PbiHero";

const ITEM_HREFS = { item: (item: { id: string }) => taskUrl(item.id), execution: executionUrl };

// A PBI inside Flow (plan AB): its fields, description and acceptance criteria, its tasks and executions, and beside them its
// child items (nested to any depth), bugs and files. Nothing here needs Azure DevOps.
export function PbiPageView({ page, problem }: { page: PbiPage; problem?: string }) {
  const { pbi, tasks } = page;

  return (
    <>
      <Breadcrumbs crumbs={crumbsOf(page)} />
      {problem && <p className="result-error">PBI-{pbi.adoId} was created, but: {problem}</p>}
      <PbiHero page={page} />
      <div className="pbi-columns">
        <div>
          <Panel title="Description"><TextBlock text={pbi.descriptionMd} /></Panel>
          <Panel title="Acceptance criteria"><TextBlock text={pbi.acceptanceCriteriaMd} /></Panel>
          <Panel title="Tasks" aside={<small>{tasks.length}</small>}><ItemList items={tasks} empty="None yet." hrefs={ITEM_HREFS} /></Panel>
        </div>
        <div>
          <Panel title="Executions"><PbiExecutions executions={page.executions} /></Panel>
          <Panel title="Child items"><ChildItems items={page.children} /></Panel>
          <Panel title="Bugs"><ChildItems items={page.bugs} /></Panel>
          <Panel title="Attachments"><PbiAttachments adoId={pbi.adoId} attachments={page.attachments} /></Panel>
        </div>
      </div>
    </>
  );
}

function ChildItems({ items }: { items: PbiPage["children"] }) {
  return items.length === 0 ? <p className="empty">None.</p> : <ChildItemRows items={items} hrefOf={pbiUrl} />;
}

function TextBlock({ text }: { text: string | null }) {
  return text ? <MarkdownBlock text={text} /> : <p className="empty">Empty.</p>;
}

function crumbsOf({ pbi, parent }: PbiPage): Crumb[] {
  const parentCrumb: Crumb[] = parent ? [{ label: `PBI-${parent.adoId}`, href: pbiUrl(parent.adoId) }] : [];

  return [{ label: "Tasks", href: "/tasks" }, ...parentCrumb, { label: `PBI-${pbi.adoId}` }];
}
