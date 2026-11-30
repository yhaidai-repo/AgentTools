UPDATE "data_access" SET "tool" = 'read_pr_threads' WHERE "tool" = 'better-review:threads';--> statement-breakpoint
UPDATE "run_tool_call" SET "tool" = 'read_pr_threads' WHERE "tool" = 'better-review:threads';
