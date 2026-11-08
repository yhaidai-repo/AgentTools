import { z } from "zod";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { activeClaim, claimEnd } from "./activeClaim";
import { claimRequestText, releaseRequestText, untilText } from "./claimRequest";
import { claimHeldText } from "./guardTexts";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";
import { DEFAULT_CLAIM_MINUTES, MAX_CLAIM_MINUTES } from "./sqlLocalConstants";
import { instanceInput } from "./sqlLocalInputs";
import { defineSqlLocalTool } from "./sqlLocalTool";

interface ClaimInput {
  name: string;
  minutes?: number;
  note?: string;
}

const MAX_NOTE_CHARS = 300;

// A claim and its release are logged calls, and the data access log is where they are read back (activeClaim): they change
// nothing outside the log, so neither carries the destructive annotation.
export function claimTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_claim",
    description: `Claim a local SQL Server for a while, before a change other agents' work should not run into: while you hold the claim, nobody else can restore (replacing), reset or remove it. Ordinary writes (sql_execute) are never blocked, by a claim or otherwise. A claim ends when it runs out (minutes, default ${DEFAULT_CLAIM_MINUTES}, at most ${MAX_CLAIM_MINUTES}) or with sql_local_release; claim again to renew it. A server another owner has claimed is refused, with who, how long and why. sql_local_status shows the claim.`,
    input: {
      name: instanceInput,
      minutes: z.number().int().min(1).max(MAX_CLAIM_MINUTES).optional().describe(`How long to hold it, in minutes. Default ${DEFAULT_CLAIM_MINUTES}.`),
      note: z.string().trim().min(1).max(MAX_NOTE_CHARS).optional().describe("What you are doing with it, shown to whoever is refused, e.g. rebuilding the orders data"),
    },
    instance: (value) => value.name,
    request: (value, environment) => claimRequestText({ name: value.name, minutes: minutesOf(value), until: claimEnd(environment.options.now(), minutesOf(value)), owner: environment.context.owner, note: value.note }),
    handler: (value, environment) => claim(environment, value),
  });
}

async function claim(env: SqlLocalEnvironment, value: ClaimInput): Promise<OutsideToolResult> {
  const held = await activeClaim(env, value.name);
  const now = env.options.now();

  if (held && held.owner !== env.context.owner) {
    const message = `${claimHeldText(value.name, held, now)} Claim it after it ends or once ${held.owner} releases it.`;

    return { text: message, isError: true, refusal: message };
  }

  const minutes = minutesOf(value);
  const verb = held ? "Renewed your claim on" : "Claimed";

  return { text: `${verb} ${value.name} for ${minutes} min, until ${untilText(claimEnd(now, minutes))}. Nobody else can restore (replacing), reset or remove it meanwhile; ordinary writes are not blocked. sql_local_release ends the claim early.` };
}

function minutesOf(value: ClaimInput): number {
  return value.minutes ?? DEFAULT_CLAIM_MINUTES;
}

export function releaseTool(env: SqlLocalEnvironment) {
  return defineSqlLocalTool(env, {
    name: "sql_local_release",
    description: "Release your claim on a local SQL Server, so others can restore, reset or remove it again. Only the holder can release a claim, unless it has run out already.",
    input: { name: instanceInput },
    instance: (value) => value.name,
    request: (value, environment) => releaseRequestText(value.name, environment.context.owner),
    handler: (value, environment) => release(environment, value.name),
  });
}

async function release(env: SqlLocalEnvironment, name: string): Promise<OutsideToolResult> {
  const held = await activeClaim(env, name);

  if (!held) {
    return { text: `${name} has no claim to release.` };
  }

  if (held.owner !== env.context.owner) {
    const message = `${claimHeldText(name, held, env.options.now())} Only ${held.owner} can release it before then.`;

    return { text: message, isError: true, refusal: message };
  }

  return { text: `Released your claim on ${name}.` };
}
