import type { PrefsStorage } from "@/models/PrefsStorage";
import type { Viewport } from "@/models/Viewport";

// What the workspace remembers per viewer and vault: which pipelines are collapsed and where the viewport is. It lives in
// localStorage, which can be missing or throw (private window, blocked site data), so every access is guarded and the
// workspace works without it.

export function browserStorage(): PrefsStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function key(vault: string, name: string): string {
  return `powerloom-flow:${vault}:${name}`;
}

function readJson(storage: PrefsStorage | null, vault: string, name: string): unknown {
  try {
    const text = storage?.getItem(key(vault, name));

    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: PrefsStorage | null, vault: string, name: string, value: unknown): void {
  try {
    storage?.setItem(key(vault, name), JSON.stringify(value));
  } catch {
    // Nothing to do: the preference is only a convenience.
  }
}

export function readCollapsed(vault: string, storage = browserStorage()): Set<string> {
  const stored = readJson(storage, vault, "collapsed");

  return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
}

export function writeCollapsed(vault: string, collapsed: ReadonlySet<string>, storage = browserStorage()): void {
  writeJson(storage, vault, "collapsed", [...collapsed]);
}

export function readViewport(vault: string, storage = browserStorage()): Viewport | null {
  const stored = readJson(storage, vault, "viewport") as Partial<Viewport> | null;

  return stored && [stored.x, stored.y, stored.zoom].every((value) => typeof value === "number" && Number.isFinite(value)) ? (stored as Viewport) : null;
}

export function writeViewport(vault: string, viewport: Viewport, storage = browserStorage()): void {
  writeJson(storage, vault, "viewport", viewport);
}
