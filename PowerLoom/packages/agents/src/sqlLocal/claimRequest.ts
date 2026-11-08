import type { ClaimText } from "./models/ClaimText";
import type { ParsedClaim } from "./models/ParsedClaim";

// How a claim is written into the data access log, which is where claims live, and read back. One format, one parser:
//   claim dev for 30 min until 2026-11-08T10:00:00Z by powerloom-run-7: fixing the orders table
const CLAIM = /^claim (\S+) for (\d+) min until (\S+) by (\S+?)(?:: ([\s\S]*))?$/;

export function claimRequestText(claim: ClaimText): string {
  const written = `claim ${claim.name} for ${claim.minutes} min until ${untilText(claim.until)} by ${claim.owner}`;
  const note = claim.note?.replace(/\s+/g, " ").trim();

  return note ? `${written}: ${note}` : written;
}

export function releaseRequestText(name: string, owner: string): string {
  return `release ${name} by ${owner}`;
}

// The claim a logged request names; null for text that is not one.
export function parseClaimRequest(request: string): ParsedClaim | null {
  const match = CLAIM.exec(request);
  const until = match ? new Date(match[3]) : null;

  if (!match || !until || Number.isNaN(until.getTime())) {
    return null;
  }

  return { name: match[1], minutes: Number(match[2]), until, owner: match[4], note: match[5] ?? "" };
}

// Whole seconds, as the log shows them.
export function untilText(until: Date): string {
  return until.toISOString().replace(/\.\d{3}Z$/, "Z");
}
