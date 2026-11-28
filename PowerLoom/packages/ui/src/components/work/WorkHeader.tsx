import type { CSSProperties, ReactNode } from "react";
import type { Crumb } from "../../models/Crumb";
import type { WorkStatus } from "../../models/WorkStatus";
import { Breadcrumbs } from "../Breadcrumbs";
import { WorkStatusPill } from "./WorkStatusPill";

interface WorkHeaderProps {
  crumbs?: Crumb[];
  /** What keeps the page current (RunWatch, AutoRefresh), with its Live mark. */
  watch?: ReactNode;
  id: ReactNode;
  kind?: ReactNode;
  status: WorkStatus;
  /** After the status: links to other sites (ADO ↗, PR ↗) and in-flow chips. */
  marks?: ReactNode;
  /** Plain text: a title is never a link. */
  title: ReactNode;
  /** Before the title, e.g. an agent's colour picker. */
  titleLead?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Links to what the item belongs to, then the type's own facts, then its times and notes. */
  facts: { context?: ReactNode; own?: ReactNode; time?: ReactNode };
  stats?: ReactNode;
  notes?: ReactNode;
  live?: ReactNode;
  track?: ReactNode;
  style?: CSSProperties;
}

// The one header of everything the agents work on (headers standard, user decision 2026-11-28): the same zones in the
// same order for every type, and a zone with nothing to show disappears.
export function WorkHeader({ crumbs, watch, id, kind, status, marks, title, titleLead, description, actions, facts, stats, notes, live, track, style }: WorkHeaderProps) {
  return (
    <>
      {crumbs && <Breadcrumbs crumbs={crumbs} />}
      {watch}
      <section className="pbi-hero" style={style}>
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id">
              <span className="id">{id}</span>
              {kind}
              <WorkStatusPill status={status} />
              {marks}
            </div>
            <h1 className="item-title-head">{titleLead}{title}</h1>
            {hasContent(description) && <p className="hero-description">{description}</p>}
          </div>
          {hasContent(actions) && <div className="hero-actions">{actions}</div>}
        </div>
        <WorkFacts facts={facts} />
        {hasContent(stats) && <div className="hero-stats">{stats}</div>}
        {notes}
        {live}
        {track}
      </section>
    </>
  );
}

// A group whose facts all turn out empty is hidden by its style (.work-fact-group:empty).
function WorkFacts({ facts }: { facts: WorkHeaderProps["facts"] }) {
  const inZoneOrder = { context: facts.context, own: facts.own, time: facts.time };
  const groups = Object.entries(inZoneOrder).filter(([, content]) => hasContent(content));

  if (groups.length === 0) {
    return null;
  }

  return (
    <div className="hero-facts work-facts">
      {groups.map(([name, content]) => <span key={name} className="work-fact-group">{content}</span>)}
    </div>
  );
}

// What React would draw something for; a list counts when one of its entries does.
function hasContent(node: ReactNode): boolean {
  if (Array.isArray(node)) {
    return node.some(hasContent);
  }

  return node !== undefined && node !== null && node !== "" && typeof node !== "boolean";
}
