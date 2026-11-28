import { createPortal } from "react-dom";
import { OrbitMark } from "./OrbitMark";

// Covers the page, not the top menu, while the newly selected vault's data loads (user decision 2026-11-27).
export function VaultSwitchLoader({ vault }: { vault: string }) {
  if (typeof document === "undefined") {
    return null;
  }

  // Rendered on the body: the top menu's backdrop-filter would otherwise hold this fixed overlay inside the menu.
  return createPortal(
    <div className="vault-switch" role="status" aria-live="polite">
      <OrbitMark />
      <span className="orbit-caption">Opening {vault}…</span>
    </div>,
    document.body,
  );
}
