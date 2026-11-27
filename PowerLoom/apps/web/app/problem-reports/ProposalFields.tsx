import type { components } from "@powerloom/client";

type Proposal = components["schemas"]["ReportProposal"];

const TYPES = [
  { value: "issue", label: "Known issue" },
  { value: "question", label: "Open question" },
  { value: "www", label: "What went wrong" },
  { value: "duplicate", label: "Duplicate" },
  { value: "none", label: "No record" },
];

// Fields of every type stay in the form and only the chosen type's are shown: a switch keeps what was typed, and the approve
// call sends the chosen type's fields only.
export function ProposalFields({ proposal, fallbackTitle, type, onTypeChange }: { proposal: Proposal | null; fallbackTitle: string; type: string; onTypeChange: (type: string) => void }) {
  return (
    <>
      <label className="field">
        <span>Record type</span>
        <select name="type" value={type} onChange={(event) => onTypeChange(event.target.value)}>
          {TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Title</span>
        <input type="text" name="title" defaultValue={proposal?.title ?? fallbackTitle} />
      </label>
      <label className="field">
        <span>Text</span>
        <textarea name="text" rows={6} defaultValue={proposal?.text ?? ""} />
      </label>
      <div hidden={type !== "question"}>
        <label className="field">
          <span>Default answer<small>one per line</small></span>
          <textarea name="default" rows={3} defaultValue={(proposal?.default ?? []).join("\n")} />
        </label>
        <label className="field">
          <span>Options<small>one per line</small></span>
          <textarea name="options" rows={4} defaultValue={(proposal?.options ?? []).join("\n")} />
        </label>
      </div>
      <div hidden={type !== "www"}>
        <label className="field">
          <span>Fault</span>
          <select name="fault" defaultValue={proposal?.fault === "Agent" ? "Agent" : "Human"}>
            <option value="Human">Human</option>
            <option value="Agent">Agent</option>
          </select>
        </label>
        <label className="field">
          <span>Planned</span>
          <textarea name="planned" rows={3} defaultValue={proposal?.planned ?? ""} />
        </label>
        <label className="field">
          <span>Happened</span>
          <textarea name="happened" rows={3} defaultValue={proposal?.happened ?? ""} />
        </label>
      </div>
      <div hidden={type !== "duplicate"}>
        <label className="field">
          <span>Duplicate of<small>a record reference</small></span>
          <input type="text" name="duplicateOf" defaultValue={proposal?.duplicateOf ?? ""} />
        </label>
      </div>
    </>
  );
}
