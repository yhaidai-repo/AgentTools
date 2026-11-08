import type { PrefsStorage } from "@/models/PrefsStorage";
import type { Viewport } from "@/models/Viewport";

// What the workspace remembers per viewer and vault: which pipelines are collapsed and where the viewport is; and per viewer
// alone, whether the agent panel is folded. It lives in
// localStorage, which can be missing or throw (private window, blocked site data), so every access is guarded and the
// workspace works without it.

export function browserStorage(): PrefsStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const PALETTE_FOLDED_KEY = "powerloom-flow:palette-folded";

function key(vault: string, name: string): string {
  return `powerloom-flow:${vault}:${name}`;
}

function readJson(storage: PrefsStorage | null, storageKey: string): unknown {
  try {
    const text = storage?.getItem(storageKey);

    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: PrefsStorage | null, storageKey: string, value: unknown): void {
  try {
    storage?.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Nothing to do: the preference is only a convenience.
  }
}

export function readCollapsed(vault: string, storage = browserStorage()): Set<string> {
  const stored = readJson(storage, key(vault, "collapsed"));

  return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
}

export function writeCollapsed(vault: string, collapsed: ReadonlySet<string>, storage = browserStorage()): void {
  writeJson(storage, key(vault, "collapsed"), [...collapsed]);
}

export function readViewport(vault: string, storage = browserStorage()): Viewport | null {
  const stored = readJson(storage, key(vault, "viewport")) as Partial<Viewport> | null;

  return stored && [stored.x, stored.y, stored.zoom].every((value) => typeof value === "number" && Number.isFinite(value)) ? (stored as Viewport) : null;
}

export function writeViewport(vault: string, viewport: Viewport, storage = browserStorage()): void {
  writeJson(storage, key(vault, "viewport"), viewport);
}

export function readPaletteFolded(storage = browserStorage()): boolean {
  return readJson(storage, PALETTE_FOLDED_KEY) === true;
}

export function writePaletteFolded(folded: boolean, storage = browserStorage()): void {
  writeJson(storage, PALETTE_FOLDED_KEY, folded);
}
