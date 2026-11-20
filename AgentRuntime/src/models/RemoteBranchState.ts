// What the remote says about a branch: its fetched tip, that it has none, or that it could not be asked.
export type RemoteBranchState = { status: "tip"; tip: string } | { status: "absent" } | { status: "unreachable" };
