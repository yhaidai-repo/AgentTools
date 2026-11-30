import { ONLY_REPO_NOTE } from "@powerloom/core/src/forms/defaultRepoChoice";
import { HrefLink } from "../components/HrefLink";
import type { RepoPanelProps } from "../models/RepoPanelProps";
import { RepoChip } from "./RepoChip";

export function RepoPanel({ repos, chosen, onToggle, settingsHref = "/settings", isPreselected = false }: RepoPanelProps) {
  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Repositories <small>what research and planning clone</small></span>
      {repos.length === 0 && <p className="hint">None enabled: turn them on in <HrefLink plain href={settingsHref}>Settings → Repositories</HrefLink>.</p>}
      {isPreselected && <p className="hint">{ONLY_REPO_NOTE}</p>}
      <div className="repo-chips">
        {repos.map((name) => <RepoChip key={name} name={name} chosen={chosen.includes(name)} onToggle={onToggle} />)}
      </div>
      {chosen.map((name) => <input key={name} type="hidden" name="repo" value={name} />)}
    </div>
  );
}
