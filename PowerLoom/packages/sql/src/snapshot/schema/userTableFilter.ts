// For queries that alias sys.schemas as s and sys.tables as t. dbo.sysdiagrams is the diagram designer's own table.
export const USER_TABLE_FILTER = "t.is_ms_shipped = 0 AND NOT (s.name = 'dbo' AND t.name = 'sysdiagrams')";
