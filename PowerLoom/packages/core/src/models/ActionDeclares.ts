// What a user action's script may reach: the built-in actions it calls (by name, `reads` read-only, `writes` writing or
// destructive), the outside hosts and the secrets' names.
export interface ActionDeclares {
  reads: string[];
  writes: string[];
  hosts: string[];
  secrets: string[];
}
