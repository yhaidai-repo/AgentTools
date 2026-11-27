import { createPortal } from "react-dom";
import { PowerLoomMark } from "./PowerLoomMark";

// Covers the page, not the top menu, while the newly selected vault's data loads (user decision 2026-11-27).
export function VaultSwitchLoader({ vault }: { vault: string }) {
  if (typeof document === "undefined") {
    return null;
  }

  // Rendered on the body: the top menu's backdrop-filter would otherwise hold this fixed overlay inside the menu.
  return createPortal(
    <div className="vault-switch" role="status" aria-live="polite">
      <div className="orbit" aria-hidden="true">
        <span className="orbit-glow" />
        <span className="orbit-tile">
          <PowerLoomMark size={52} />
        </span>
      </div>
      <span className="vault-switch-text">Opening {vault}…</span>
    </div>,
    document.body,
  );
}
