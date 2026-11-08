import { z } from "zod";
import { DEFAULT_PERIOD, PERIOD_KEYS } from "../periods";
import { isVaultFolderName } from "../vaultPage/vaultRoot";

// The inputs the read commands share (stage 2 of the powerloom-mcp design, 2026-10-23), described once so every tool
// explains them the same way.
export const vaultInput = z.string().trim().min(1).refine(isVaultFolderName, "one vault folder name, without paths").describe("The vault, e.g. work-projects (Settings lists them)");
const PERIOD_DESCRIPTION = "The period, as the pages' switch: 1h, today, week, sprint (the vault's current sprint) or 30d";
export const periodInput = z.enum(PERIOD_KEYS).default(DEFAULT_PERIOD).describe(PERIOD_DESCRIPTION);
// For the lists that take an executionId, which lists all of that execution's work whenever it happened.
export const periodUnlessExecutionInput = periodInput.describe(`${PERIOD_DESCRIPTION}; not used when executionId is given`);
export const pbiIdInput = z.number().int().positive().describe("The PBI's id, e.g. 38519");
export const limitInput = (max: number, fallback: number) => z.number().int().min(1).max(max).default(fallback).describe(`Most rows to answer (up to ${max})`);
export const trashPathInput = z.string().trim().min(1).describe("The trashed note's path, as vault_trash lists it");
export const deadLetterIdInput = z.string().trim().min(1).describe("The dead letter's id (deadletter_list)");

// Register records are one heading and its lines: a line break in a title or a list entry, or a heading line in the
// text, would start a record of its own (VaultCapture refuses them too).
export const oneLineInput = z.string().trim().min(1).refine((value) => !/[\r\n]/.test(value), "one line, no line breaks");
export const noHeadingLinesInput = z.string().trim().min(1).refine((value) => !/^\s*#/m.test(value), "no heading lines (a line starting with #)");
