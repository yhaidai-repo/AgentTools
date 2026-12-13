import type { PageLink } from "../models/PageLink";

export function pageLinksBlock(links: PageLink[]): string {
  return ["PowerLoom pages:", ...links.map((link) => `- ${link.id}: ${link.url}`)].join("\n");
}
