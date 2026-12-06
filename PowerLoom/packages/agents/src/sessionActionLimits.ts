// The SQL readers work only with a SQL grant. A chat gets them from the grant's own tools, so it is never offered them
// from the list of every action, also when it has no grant and so no tool.
export const SESSION_SQL_TOOLS = new Set(["sql_query", "sql_describe", "sql_databases"]);

// The same for every action that needs a grant of the session.
export const SESSION_GRANT_TOOLS = new Set([...SESSION_SQL_TOOLS, "read_test_cases"]);
