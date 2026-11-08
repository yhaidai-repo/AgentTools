import type { RunCaptureView } from "@powerloom/core";
import { Panel } from "../components/Panel";

// VaultCapture results: created or appended drafts, or the module's reasons for rejecting.
export function RunCaptures({ captures }: { captures: RunCaptureView[] }) {
  if (captures.length === 0) {
    return null;
  }

  return (
    <Panel title="Vault captures">
      <div className="item-rows">
        {captures.map((capture) => (
          <div key={capture.id} className="item-row">
            <span className={capture.status === "rejected" ? "dot error" : "dot ok"} />
            <span className="item-title">{capture.name}<span className="file-meta">{capture.filePath ?? ""}{capture.errors.length > 0 ? ` · ${capture.errors.join("; ")}` : ""}</span></span>
            <span className="item-state">{capture.status}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
