import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { htmlToMarkdown } from "@powerloom/vault";
import { z } from "zod";
import type { AgentDeps } from "./models/AgentDeps";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";
import type { OutsideResource } from "./models/OutsideResource";
import type { OutsideToolResult } from "./models/OutsideToolResult";
import { defineOutsideTool } from "./outsideAccess";

export const CONFLUENCE_INTEGRATION = "confluence";

// A page's text is cut here so one long page can't fill the agent's context.
const MAX_PAGE_CHARS = 60_000;

// Atlassian answers 401 for a bad token and 403 for a page the account may not see: both are access, not errors.
const DENIED_STATUSES = [401, 403];

// The Confluence tools, for an agent with the integration switched on in its Config (user decision 2026-10-02). They use
// the run's vault's Confluence account (user decision 2026-11-09: per vault); while the vault's Confluence is off or
// incomplete they stay, and every call answers with why. Read only. Every call goes to the data access log.
export function createConfluenceTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  const isOn = agent.capabilities.integrations?.[CONFLUENCE_INTEGRATION] === true;

  return isOn ? [readPageTool(deps, context), searchTool(deps, context)] : [];
}

function readPageTool(deps: AgentDeps, context: OutsideAccessContext) {
  return defineOutsideTool(deps.outside, context, {
    name: "read_confluence_page",
    annotations: { readOnly: true },
    description: "Read a Confluence page as Markdown: a spec, design or how-to the PBI, a doc or a search result points to. Takes the page's link.",
    input: { url: z.string().url().describe("The page link, e.g. https://<site>.atlassian.net/wiki/spaces/ZZ/pages/123/Title") },
    resource: (input) => resourceOf(siteOf(input.url)),
    request: (input) => input.url,
    handler: async (input) => {
      const { client, problem } = deps.confluence;

      if (!client) {
        return unavailable(problem);
      }

      try {
        const page = await client.page(input.url);
        const text = htmlToMarkdown(page.html);
        const cut = text.length > MAX_PAGE_CHARS ? `\n\n[cut at ${MAX_PAGE_CHARS} of ${text.length} characters]` : "";

        return { text: `# ${page.title} (version ${page.version})\n\n${text.slice(0, MAX_PAGE_CHARS)}${cut}`, rows: 1, truncated: cut.length > 0 };
      } catch (error) {
        return failure(`Can't read the page: ${(error as Error).message}`, error);
      }
    },
  });
}

function searchTool(deps: AgentDeps, context: OutsideAccessContext) {
  return defineOutsideTool(deps.outside, context, {
    name: "search_confluence",
    annotations: { readOnly: true },
    description: "Find Confluence pages whose text matches, best match first. Returns titles, links and excerpts; read a page with read_confluence_page.",
    input: {
      text: z.string().min(2).describe("Words to find, e.g. a term or a feature"),
      space: z.string().optional().describe("A space key to search only that space, e.g. ZZ"),
    },
    resource: () => resourceOf(deps.confluence.site ?? "confluence"),
    request: (input) => (input.space ? `search "${input.text}" in ${input.space}` : `search "${input.text}"`),
    handler: async (input) => {
      const { client, site, problem } = deps.confluence;

      if (!client || !site) {
        return unavailable(problem);
      }

      try {
        const hits = await client.search(site, input.text, input.space ?? null);
        const lines = hits.map((hit) => `- ${hit.title}: ${hit.url}${hit.excerpt ? ` – ${hit.excerpt}` : ""}`);

        return { text: lines.length > 0 ? lines.join("\n") : "No pages found.", rows: hits.length };
      } catch (error) {
        return failure(`Search failed: ${(error as Error).message}`, error);
      }
    },
  });
}

// The vault's Confluence is off or incomplete: a guard's no, not an error of Confluence.
function unavailable(problem: string | null): OutsideToolResult {
  const text = problem ?? "Confluence isn't available for this vault.";

  return { text, isError: true, refusal: text };
}

function failure(text: string, error: unknown): OutsideToolResult {
  const status = (error as { status?: number }).status;

  return { text, isError: true, denied: status !== undefined && DENIED_STATUSES.includes(status) };
}

// One Confluence site is one resource; its host names it.
function resourceOf(site: string): OutsideResource {
  return { kind: "confluence", resource: hostOf(site), target: site };
}

function siteOf(url: string): string {
  return `https://${hostOf(url)}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
