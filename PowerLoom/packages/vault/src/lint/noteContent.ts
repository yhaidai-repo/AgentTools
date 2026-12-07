import type { ProseLine } from "../models/ProseLine";
import { isFenceLine } from "../review/wikiLinks";

// Git's blobs and a Windows working copy differ in line ends, and some Windows editors add a byte order mark.
export function normalizedContent(content: string): string {
  return content.replace(/^﻿/, "").replaceAll("\r\n", "\n");
}

export function allLines(content: string): ProseLine[] {
  return content.split("\n").map((text, index) => ({ text, line: index + 1 }));
}

// The lines outside fenced code blocks, inline code included.
export function unfencedLines(content: string): ProseLine[] {
  let inFence = false;

  return allLines(content).filter(({ text }) => {
    const isFence = isFenceLine(text);

    inFence = isFence ? !inFence : inFence;

    return !isFence && !inFence;
  });
}
