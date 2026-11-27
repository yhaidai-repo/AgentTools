import { evidenceItemInput } from "@powerloom/core";
import { z } from "zod";

// Where a claim may still be unverified (e.g. a repo picked from the catalog): no evidence marks it so.
export const optionalEvidenceInput = z.array(evidenceItemInput).default([]);

export const resultStatusInput = z
  .enum(["complete", "partial", "not_found", "blocked"])
  .describe("complete: answered; partial: what you have so far; not_found: looked and it isn't there (write_result then says complete, or partial when the search was cut short); blocked: something stops you, named in the result");
