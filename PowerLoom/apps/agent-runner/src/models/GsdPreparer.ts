import type { GsdWorktreePreparer } from "../GsdWorktreePreparer";

export type GsdPreparer = Pick<GsdWorktreePreparer, "prepare" | "extensionsOf">;
