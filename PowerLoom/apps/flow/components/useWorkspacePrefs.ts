"use client";

import { useEffect, useState } from "react";
import { readCollapsed, readPaletteFolded, readViewport, writeCollapsed, writePaletteFolded, writeViewport } from "@/lib/workspacePrefs";
import type { Viewport } from "@/models/Viewport";

export interface WorkspacePrefs {
  /** False until the stored preferences are read (the server has none, so the canvas waits for the browser). */
  ready: boolean;
  collapsed: ReadonlySet<string>;
  viewport: Viewport | null;
  paletteFolded: boolean;
  toggleCollapsed(id: string): void;
  renameCollapsed(from: string, to: string): void;
  forget(id: string): void;
  saveViewport(viewport: Viewport): void;
  togglePaletteFolded(): void;
}

// What the viewer keeps per vault: the collapsed pipelines and the viewport; and whether the agent panel is folded. All in
// localStorage (lib/workspacePrefs).
export function useWorkspacePrefs(vault: string): WorkspacePrefs {
  const [ready, setReady] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [paletteFolded, setPaletteFolded] = useState(false);

  useEffect(() => {
    setCollapsed(readCollapsed(vault));
    setViewport(readViewport(vault));
    setPaletteFolded(readPaletteFolded());
    setReady(true);
  }, [vault]);

  const change = (update: (next: Set<string>) => void) => {
    const next = new Set(collapsed);

    update(next);
    setCollapsed(next);
    writeCollapsed(vault, next);
  };

  const toggleCollapsed = (id: string) => change((next) => {
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
  });
  const renameCollapsed = (from: string, to: string) => change((next) => {
    if (next.delete(from)) {
      next.add(to);
    }
  });
  const forget = (id: string) => change((next) => void next.delete(id));
  const saveViewport = (next: Viewport) => writeViewport(vault, next);
  const togglePaletteFolded = () => {
    setPaletteFolded(!paletteFolded);
    writePaletteFolded(!paletteFolded);
  };

  return { ready, collapsed, viewport, paletteFolded, toggleCollapsed, renameCollapsed, forget, saveViewport, togglePaletteFolded };
}
