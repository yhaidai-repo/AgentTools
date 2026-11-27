// The capture tools (stage 5) write the notes of the chat's own vault, and the code rules tools read and change them: the session's vault,
// never one the chat names, so a chat in one vault can't write into or read the notes of another.
export const WRITES_INTO_SESSION_VAULT = new Set(["vault.capture", "register.add", "register.close", "fact.propose", "fact.saveSettings", "workHours.saveSettings", "workSchedule.save", "www.create", "failure.report", "codeRules.read", "codeRules.check", "codeRules.add", "codeRules.update", "codeRules.retire", "codeRules.promote", "actions.list"]);

// Generic SQL commands accept a caller-selected vault and have no session grant. Never offer them in a chat,
// including when the grant-checked readers are absent. Other callers retain the generic command contracts.
export const SESSION_SQL_TOOLS = new Set(["sql_query", "sql_describe", "sql_databases"]);
