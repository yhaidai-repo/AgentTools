/** An agent's grant of a user action: none, in force, or suspended because the action's declaration changed since a person granted it. */
export type ActionGrantState = "off" | "granted" | "changed";
