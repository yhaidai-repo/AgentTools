import type { ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import type { AgentDeps } from "../models/AgentDeps";
import type { BrowserAccess } from "../models/BrowserAccess";
import type { DevHubAccess } from "../models/DevHubAccess";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { OutsideResource } from "../models/OutsideResource";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import { placeholderValues, redactionValues, SECRETS_NEED_DEVHUB } from "./devHubSecrets";
import { fillPlaceholders } from "./secretPlaceholders";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

type HttpInput = { method: (typeof METHODS)[number]; url: string; headers?: Record<string, string>; body?: string; contentType?: string };

// Secrets stay in DevHub (user decisions 2026-10-20 and 2026-10-30): the agent learns value names; the runner fills
// them into a request PowerLoom's browser service sends through its egress proxy (an API call with a key), and the
// answer comes back with every known secret replaced.
export function createSecretTools(deps: AgentDeps, context: OutsideAccessContext, browser: BrowserAccess, devHub: DevHubAccess | null): ToolDefinition<any>[] {
  return [listSecretNamesTool(deps, context, browser, devHub), httpRequestTool(deps, context, browser, devHub)];
}

function listSecretNamesTool(deps: AgentDeps, context: OutsideAccessContext, browser: BrowserAccess, devHub: DevHubAccess | null) {
  return defineOutsideTool(deps.outside, context, {
    name: "list_secret_names",
    annotations: { readOnly: true },
    description: "List the names of the dev-secrets values DevHub holds for you (never their values): users, passwords, API keys, URLs. Use a name in browser_type_secret or as {{secret:<name>}} in http_request.",
    input: {},
    resource: () => secretNamesResource(browser, devHub),
    request: () => "list secret names",
    handler: async () => {
      if (!devHub) {
        return { text: SECRETS_NEED_DEVHUB, isError: true };
      }

      const answer = await devHub.client.secretNames();

      if (!answer.ok) {
        return failure(answer);
      }

      return { text: answer.value.names.join("\n"), rows: answer.value.names.length };
    },
  });
}

function httpRequestTool(deps: AgentDeps, context: OutsideAccessContext, browser: BrowserAccess, devHub: DevHubAccess | null) {
  return defineOutsideTool(deps.outside, context, {
    name: "http_request",
    annotations: { destructive: true },
    description: `Send an HTTP request through PowerLoom's browser egress (only the vault's browser origins: ${browser.allowedOrigins.join(", ") || "none yet"}; localhost is the host PC) with secrets filled in: write {{secret:<name>}} where a value goes, or {{secret:<name>|basic}} for a Basic authorization header whose password is the secret. Send a secret only to the service it belongs to. The answer's body is cut at 60k characters and has the raw secret values replaced; its headers and encoded forms of a secret (Basic, base64) are not filtered, so never copy them into your output.`,
    input: {
      method: z.enum(METHODS),
      url: z.string().url(),
      headers: z.record(z.string(), z.string()).optional().describe('e.g. { "Authorization": "{{secret:app-api-key|basic}}", "Accept": "application/json" }'),
      body: z.string().optional().describe("The request body; placeholders allowed"),
      contentType: z.string().optional().describe("Default application/json"),
    },
    resource: (input) => resourceOf(browser, new URL(input.url).host),
    request: (input) => `${input.method} ${input.url}`,
    handler: async (input) => sendRequest(browser, devHub, input),
  });
}

async function sendRequest(browser: BrowserAccess, devHub: DevHubAccess | null, input: HttpInput): Promise<OutsideToolResult> {
  const headers = input.headers ?? {};
  const secrets = await placeholderValues(devHub, [input.url, input.body ?? "", ...Object.values(headers)]);

  if (!secrets.ok) {
    return failure(secrets);
  }

  const fill = (text: string) => fillPlaceholders(text, secrets.values);
  const redact = [...secrets.values.values(), ...(await redactionValues(devHub))];
  const answer = await browser.client.httpRequest({ method: input.method, url: fill(input.url), headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, fill(value)])), body: input.body === undefined ? undefined : fill(input.body), contentType: input.contentType, allowedOrigins: browser.allowedOrigins, redact });

  if (!answer.ok) {
    return failure(answer);
  }

  const { status, headers: answerHeaders, body, bodyCut } = answer.value;
  const headerLines = Object.entries(answerHeaders).map(([name, value]) => `${name}: ${value}`);

  return { text: [`HTTP ${status}`, ...headerLines, "", body, ...(bodyCut ? ["[body cut at 60000 characters]"] : [])].join("\n"), isError: status >= 500, truncated: bodyCut };
}

function failure(answer: { message: string; denied: boolean }): OutsideToolResult {
  return { text: answer.message, isError: true, denied: answer.denied };
}

// The names come from DevHub, so the call is DevHub's; without DevHub it fails before reaching anything.
function secretNamesResource(browser: BrowserAccess, devHub: DevHubAccess | null): OutsideResource {
  return devHub ? { kind: "localStack", resource: "secret-names", target: devHub.url } : resourceOf(browser, "secret-names");
}

function resourceOf(browser: BrowserAccess, resource: string): OutsideResource {
  return { kind: "browser", resource, target: browser.url };
}
