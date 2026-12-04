// The capture tools (stage 5) write the notes of the chat's own vault, and the code rules and test suite tools read and change them: the session's vault,
// never one the chat names, so a chat in one vault can't write into or read the notes of another.
export const WRITES_INTO_SESSION_VAULT = new Set(["vault.capture", "register.add", "register.close", "fact.propose", "fact.saveSettings", "workHours.saveSettings", "workSchedule.save", "www.create", "failure.report", "problem.report", "codeRules.read", "codeRules.check", "codeRules.add", "codeRules.update", "codeRules.retire", "codeRules.promote", "testSuite.read", "testSuite.check", "testSuite.add", "testSuite.update", "testSuite.retire", "actions.list"]);

// The SQL readers work only with a SQL grant. A chat gets them from the grant's own tools, so it is never offered them
// from the list of every action, also when it has no grant and so no tool.
export const SESSION_SQL_TOOLS = new Set(["sql_query", "sql_describe", "sql_databases"]);

// The same for every action that needs a grant of the session.
export const SESSION_GRANT_TOOLS = new Set([...SESSION_SQL_TOOLS, "read_test_cases"]);
