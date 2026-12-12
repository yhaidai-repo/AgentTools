import type { RunOutputsView } from "@powerloom/core";
import Link from "next/link";
import type { RunHrefs } from "../models/RunHrefs";

interface RunOutputsProps {
  outputs: RunOutputsView;
  /** The sub-session that made an output, by output; empty for a run without sub-sessions. */
  producers?: Record<string, string>;
  hrefs: RunHrefs;
  /** The address of a vault note (an Obsidian link), or null when the app can't open it; without it a note shows its label, with the path on hover. */
  noteHref?: (vault: string, path: string) => string | null;
}

// What the run made, as status rows like the PBI page's items: the PBI note and refinement version, the items it
// created, and the notes the tech-writer wrote (its outputs that are no item), with one row for the recording files
// a browser case made (they show in the Recordings panel). `producers` names the sub-session that made an output, when
// one did.
export function RunOutputs({ outputs, producers = {}, hrefs, noteHref }: RunOutputsProps) {
  const { pbi, refinementVersion, items, notes, recordingFiles } = outputs;
  const pbiPath = pbi?.vaultPath;

  if (refinementVersion === null && items.length === 0 && notes.length === 0 && recordingFiles === 0) {
    return <p className="hint">None.</p>;
  }

  return (
    <div className="item-rows">
      {pbi && pbiPath && <div className="item-row"><span className="dot ok" /><NoteLink href={noteHref?.(pbi.vault, pbiPath)} path={pbiPath} label={`PBI-${pbi.adoId} note`} /></div>}
      {pbi && pbiPath && refinementVersion !== null && <div className="item-row"><span className="dot ok" /><NoteLink href={noteHref?.(pbi.vault, refinementPathOf(pbiPath, pbi.adoId))} path={refinementPathOf(pbiPath, pbi.adoId)} label={`Refinement v${refinementVersion}`} /></div>}
      {items.map((item) => (
        <div key={item.id} className="item-row">
          <span className="dot ok" />
          <Link href={hrefs.task(item)} className="id">{item.id}</Link>
          <span className="item-title" title={item.title}>{item.title}</span>
          <span className="item-state">{item.kind} · {item.status}{producedBy(producers, item.id)}</span>
        </div>
      ))}
      {recordingFiles > 0 && <div className="item-row"><span className="dot ok" /><a href="#recordings">Recordings ({recordingFiles} {recordingFiles === 1 ? "file" : "files"})</a></div>}
      {notes.map((note) => <div key={note} className="item-row"><span className="dot ok" /><span className="item-title mono">{note}</span><span className="item-state">{producedBy(producers, note)}</span></div>)}
    </div>
  );
}

function refinementPathOf(pbiPath: string, adoId: number): string {
  return pbiPath.replace(/[^/]+$/, `PBI-${adoId}-refinement.md`);
}

function NoteLink({ href, path, label }: { href: string | null | undefined; path: string; label: string }) {
  return href ? <a href={href}>{label}</a> : <span title={path}>{label}</span>;
}

function producedBy(producers: Record<string, string>, output: string): string {
  return producers[output] ? ` · by ${producers[output]}` : "";
}
